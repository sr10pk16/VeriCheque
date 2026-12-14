import sharp from 'sharp';

export interface BoundingBox {
  label: string;
  reason: string;
  severity: 'high' | 'medium' | 'low';
  ymin: number; // 0..1000
  xmin: number; // 0..1000
  ymax: number; // 0..1000
  xmax: number; // 0..1000
}

export interface ImageForensicsMetrics {
  width: number;
  height: number;
  dHash: string;
  elaVarianceScore: number;
  meanLuminance: number;
  contrastStdDev: number;
}

export interface SyntheticChequeSpec {
  caseId: string;
  chequeNumber: string;
  accountNumber: string;
  bankBranch: string;
  customerName: string;
  payeeName: string;
  numericAmount: number;
  writtenAmount: string;
  chequeDate: string;
  micrCode: string;
  defectType:
    | 'none'
    | 'amount_alteration'
    | 'amount_words_mismatch'
    | 'signature_forgery'
    | 'micr_tampering'
    | 'counterfeit_template'
    | 'scan_noise_skew'
    | 'messy_high_value';
  boundingBoxes: BoundingBox[];
}

function escapeXml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export async function computeDifferenceHash(imageBuffer: Buffer): Promise<string> {
  const { data } = await sharp(imageBuffer)
    .resize(9, 8, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = data[y * 9 + x];
      const right = data[y * 9 + x + 1];
      bits += left > right ? '1' : '0';
    }
  }

  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

export function hammingDistanceHex(hexA: string, hexB: string): number {
  if (!hexA || !hexB || hexA.length !== hexB.length) return 64;
  let dist = 0;
  for (let i = 0; i < hexA.length; i++) {
    const xor = parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16);
    dist +=
      ((xor >> 0) & 1) +
      ((xor >> 1) & 1) +
      ((xor >> 2) & 1) +
      ((xor >> 3) & 1);
  }
  return dist;
}

export async function analyzeImageForensics(
  imageBuffer: Buffer,
): Promise<ImageForensicsMetrics> {
  const image = sharp(imageBuffer);
  const metadata = await image.metadata();
  const width = metadata.width ?? 800;
  const height = metadata.height ?? 360;

  const [dHash, stats, recompressedJpg] = await Promise.all([
    computeDifferenceHash(imageBuffer),
    sharp(imageBuffer).grayscale().stats(),
    sharp(imageBuffer).jpeg({ quality: 75 }).toBuffer(),
  ]);

  const rawOrig = await sharp(imageBuffer)
    .resize(160, 72, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer();

  const rawRecomp = await sharp(recompressedJpg)
    .resize(160, 72, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer();

  let diffSum = 0;
  for (let i = 0; i < rawOrig.length; i++) {
    diffSum += Math.abs(rawOrig[i] - rawRecomp[i]);
  }
  const elaVarianceScore = Number(
    Math.min(1, diffSum / (rawOrig.length * 14)).toFixed(3),
  );

  const channel = stats.channels[0];
  return {
    width,
    height,
    dHash,
    elaVarianceScore,
    meanLuminance: Number((channel?.mean ?? 180).toFixed(1)),
    contrastStdDev: Number((channel?.stdev ?? 32).toFixed(1)),
  };
}

export async function renderAnnotatedChequePng(
  imageBuffer: Buffer,
  boxes: BoundingBox[],
): Promise<Buffer> {
  const meta = await sharp(imageBuffer).metadata();
  const width = meta.width ?? 800;
  const height = meta.height ?? 360;

  const rectsSvg = boxes
    .map((box) => {
      const x = Math.max(2, Math.round((box.xmin / 1000) * width));
      const y = Math.max(2, Math.round((box.ymin / 1000) * height));
      const w = Math.max(
        24,
        Math.min(width - x - 2, Math.round(((box.xmax - box.xmin) / 1000) * width)),
      );
      const h = Math.max(
        20,
        Math.min(height - y - 2, Math.round(((box.ymax - box.ymin) / 1000) * height)),
      );

      const labelText = escapeXml(box.label.slice(0, 38));
      const tagWidth = Math.min(width - x - 4, Math.max(110, labelText.length * 7.2 + 14));
      const tagY = y > 24 ? y - 20 : y + h + 2;

      return `
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3"
          fill="rgba(220, 38, 38, 0.14)" stroke="#DC2626" stroke-width="2.5" />
        <rect x="${x}" y="${tagY}" width="${tagWidth}" height="18" rx="3" fill="#DC2626" />
        <text x="${x + 6}" y="${tagY + 12.5}" font-family="sans-serif" font-size="10.5"
          font-weight="700" fill="#FFFFFF">${labelText}</text>
      `;
    })
    .join('\n');

  const overlaySvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      ${rectsSvg}
    </svg>`,
  );

  return sharp(imageBuffer)
    .composite([{ input: overlaySvg, top: 0, left: 0 }])
    .png()
    .toBuffer();
}

export async function renderSyntheticChequePng(
  spec: SyntheticChequeSpec,
): Promise<{ original: Buffer; annotated: Buffer }> {
  const width = 800;
  const height = 360;

  const formattedNum = spec.numericAmount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  // Subtle deterministic tint/skew for realism
  const isCounterfeit = spec.defectType === 'counterfeit_template';
  const isSkewed = spec.defectType === 'scan_noise_skew';
  const isAltered = spec.defectType === 'amount_alteration';
  const isMismatch = spec.defectType === 'amount_words_mismatch';
  const isForgedSig = spec.defectType === 'signature_forgery';
  const isMicrTamper = spec.defectType === 'micr_tampering';

  const bgTop = isCounterfeit ? '#f4f0ea' : '#f1f5f9';
  const bgBottom = isCounterfeit ? '#e7e0d6' : '#e2e8f0';
  const accent = isCounterfeit ? '#334155' : '#0f172a';

  // Build subtle guilloché wave paths
  const waves: string[] = [];
  for (let i = 0; i < 6; i++) {
    const yBase = 65 + i * 44;
    waves.push(
      `<path d="M 20 ${yBase} Q 210 ${yBase - 14}, 400 ${yBase} T 780 ${yBase}" fill="none" stroke="rgba(15,23,42,0.045)" stroke-width="1" />`,
    );
  }

  // Signature path
  const signatureSvg = isForgedSig
    ? `<path d="M 505 268 L 535 258 L 552 272 L 580 256 L 615 270" fill="none" stroke="#1e293b" stroke-width="1.3" stroke-dasharray="3,2" />`
    : spec.defectType === 'messy_high_value'
      ? `<path d="M 495 272 C 510 242, 526 286, 548 250 C 562 278, 590 244, 622 266 C 640 274, 668 252, 695 264" fill="none" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round" />`
      : `<path d="M 500 268 C 518 242, 536 278, 558 252 C 574 274, 598 248, 628 264 C 650 270, 675 256, 700 262" fill="none" stroke="#1e293b" stroke-width="1.9" stroke-linecap="round" />`;

  // Defect visual artifacts
  const alterationPatch = isAltered
    ? `<rect x="615" y="133" width="136" height="32" fill="#e2e8f0" opacity="0.88" />
       <text x="626" y="156" font-family="monospace" font-size="18.5" font-weight="700" fill="#111827">$ ${escapeXml(formattedNum)}</text>`
    : `<text x="624" y="155" font-family="sans-serif" font-size="17" font-weight="700" fill="#0f172a">$ ${escapeXml(formattedNum)}</text>`;

  const writtenAmountColor = isMismatch ? '#1e293b' : '#0f172a';
  const micrColor = isMicrTamper ? '#334155' : '#0f172a';
  const micrY = isMicrTamper ? 324 : 326;
  const micrSkew = isMicrTamper ? 'transform="rotate(-1.3 320 324)"' : '';

  const noiseDots = isSkewed
    ? Array.from({ length: 28 }, (_, idx) => {
        const cx = ((idx * 97) % 760) + 20;
        const cy = ((idx * 53) % 320) + 20;
        return `<circle cx="${cx}" cy="${cy}" r="1.1" fill="rgba(15,23,42,0.18)" />`;
      }).join('')
    : '';

  const groupTransform = isSkewed ? 'transform="rotate(-1.2 400 180)"' : '';

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="paperGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bgTop}" />
        <stop offset="100%" stop-color="${bgBottom}" />
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#paperGrad)" />
    <g ${groupTransform}>
      <rect x="14" y="14" width="772" height="332" rx="6" fill="none" stroke="#94a3b8" stroke-width="1.5" />
      <rect x="18" y="18" width="764" height="324" rx="4" fill="none" stroke="rgba(15,23,42,0.12)" stroke-width="0.75" />
      ${waves.join('\n')}
      ${noiseDots}

      <!-- Bank Header -->
      <rect x="34" y="34" width="32" height="32" rx="4" fill="${accent}" />
      <path d="M 42 56 L 50 42 L 58 56 Z" fill="#f8fafc" />
      <text x="78" y="49" font-family="sans-serif" font-size="15" font-weight="700" fill="${accent}">${escapeXml(spec.bankBranch)}</text>
      <text x="78" y="65" font-family="sans-serif" font-size="10.5" fill="#475569">${escapeXml(spec.customerName)} · Acct ${escapeXml(spec.accountNumber)}</text>

      <!-- Cheque Number & Date -->
      <text x="750" y="48" text-anchor="end" font-family="monospace" font-size="15" font-weight="700" fill="#0f172a">NO. ${escapeXml(spec.chequeNumber)}</text>
      <text x="580" y="92" font-family="sans-serif" font-size="10.5" font-weight="600" fill="#475569">DATE</text>
      <line x1="614" y1="94" x2="750" y2="94" stroke="#64748b" stroke-width="1" />
      <text x="622" y="90" font-family="monospace" font-size="13" fill="#0f172a">${escapeXml(spec.chequeDate)}</text>

      <!-- Payee Line -->
      <text x="36" y="152" font-family="sans-serif" font-size="10.5" font-weight="600" fill="#475569">PAY TO THE</text>
      <text x="36" y="164" font-family="sans-serif" font-size="10.5" font-weight="600" fill="#475569">ORDER OF</text>
      <line x1="108" y1="162" x2="596" y2="162" stroke="#64748b" stroke-width="1" />
      <text x="116" y="156" font-family="sans-serif" font-size="16" font-weight="600" fill="#0f172a">${escapeXml(spec.payeeName)}</text>

      <!-- Numeric Amount Box -->
      <rect x="612" y="131" width="142" height="36" rx="3" fill="#ffffff" stroke="#475569" stroke-width="1.2" />
      ${alterationPatch}

      <!-- Written Amount Line -->
      <line x1="36" y1="210" x2="700" y2="210" stroke="#64748b" stroke-width="1" />
      <text x="42" y="204" font-family="sans-serif" font-size="13.5" font-weight="500" fill="${writtenAmountColor}">${escapeXml(spec.writtenAmount)}</text>
      <text x="708" y="210" font-family="sans-serif" font-size="11" font-weight="600" fill="#475569">DOLLARS</text>

      <!-- Memo & Signature -->
      <text x="36" y="274" font-family="sans-serif" font-size="10.5" font-weight="600" fill="#475569">MEMO</text>
      <line x1="78" y1="276" x2="360" y2="276" stroke="#64748b" stroke-width="1" />
      <text x="86" y="272" font-family="sans-serif" font-size="11.5" fill="#334155">Commercial Settlement · Ref ${escapeXml(spec.caseId)}</text>

      <line x1="478" y1="276" x2="750" y2="276" stroke="#64748b" stroke-width="1" />
      ${signatureSvg}
      <text x="614" y="290" text-anchor="middle" font-family="sans-serif" font-size="9.5" fill="#64748b">AUTHORIZED SIGNATURE</text>

      <!-- MICR E-13B Line -->
      <rect x="34" y="306" width="732" height="28" fill="rgba(255,255,255,0.45)" rx="2" />
      <text x="48" y="${micrY}" ${micrSkew} font-family="monospace" font-size="14.5" letter-spacing="2" font-weight="600" fill="${micrColor}">${escapeXml(spec.micrCode)}</text>
    </g>
  </svg>`;

  const original = await sharp(Buffer.from(svg)).png().toBuffer();
  const annotated =
    spec.boundingBoxes.length > 0
      ? await renderAnnotatedChequePng(original, spec.boundingBoxes)
      : original;

  return { original, annotated };
}
