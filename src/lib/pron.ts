/**
 * Chấm phát âm chạy hoàn toàn trên máy người học, không gửi giọng đi đâu.
 *
 * Cách làm: so bản ghi của bạn với giọng mẫu đã biết mốc thời gian từng nhịp (mora).
 *  1. MFCC + DTW để gióng hai bản ghi, từ đó biết nhịp nào nằm ở đâu trong giọng bạn.
 *  2. Độ dài từng nhịp: bắt lỗi trường âm và âm ngắt bị đọc gọn.
 *  3. Cao độ (F0) từng nhịp: so với kiểu trọng âm thấp/cao mong đợi.
 *  4. Độ lệch phổ: nhịp nào nghe khác giọng mẫu.
 */

export const SR = 16000;
const HOP = 160;
const WIN = 400;
const NFFT = 512;
const NMEL = 26;
const NCEP = 13;

let hann: Float32Array;
let mel: { a: number; w: Float32Array }[];
let dct: Float32Array[];

function init() {
  if (hann) return;
  hann = Float32Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)));
  const m = (f: number) => 2595 * Math.log10(1 + f / 700);
  const inv = (x: number) => 700 * (10 ** (x / 2595) - 1);
  const lo = m(100), hi = m(7200);
  const pts = Array.from({ length: NMEL + 2 }, (_, i) => (inv(lo + ((hi - lo) * i) / (NMEL + 1)) * NFFT) / SR);
  mel = [];
  for (let k = 0; k < NMEL; k++) {
    const [l, c, r] = [pts[k], pts[k + 1], pts[k + 2]];
    const a = Math.ceil(l), b = Math.floor(r);
    const w = new Float32Array(Math.max(1, b - a + 1));
    for (let i = a; i <= b; i++) w[i - a] = i < c ? (i - l) / (c - l) : (r - i) / (r - c);
    mel.push({ a, w });
  }
  dct = Array.from({ length: NCEP }, (_, i) =>
    Float32Array.from({ length: NMEL }, (_, j) => Math.cos((Math.PI * i * (j + 0.5)) / NMEL) * Math.sqrt(2 / NMEL)));
}

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2;
        const xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr; im[q] = im[p] - xi;
        re[p] += xr; im[p] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

export interface Feat { c: Float32Array[]; e: Float32Array; f0: Float32Array; n: number }

/** Trích đặc trưng: MFCC chuẩn hóa, năng lượng (dB), cao độ (Hz, 0 = vô thanh) */
export function features(x: Float32Array): Feat {
  init();
  const n = Math.max(1, Math.floor((x.length - WIN) / HOP) + 1);
  const c: Float32Array[] = [], e = new Float32Array(n);
  for (let t = 0; t < n; t++) {
    const re = new Float32Array(NFFT), im = new Float32Array(NFFT);
    let s = 0, prev = x[Math.max(0, t * HOP - 1)] || 0;
    for (let i = 0; i < WIN; i++) {
      const v = x[t * HOP + i] || 0;
      s += v * v;
      re[i] = (v - 0.97 * prev) * hann[i];
      prev = v;
    }
    e[t] = 10 * Math.log10(s / WIN + 1e-9);
    fft(re, im);
    const lm = new Float32Array(NMEL);
    for (let k = 0; k < NMEL; k++) {
      let v = 0;
      const { a, w } = mel[k];
      for (let i = 0; i < w.length; i++) { const p = a + i; v += w[i] * (re[p] * re[p] + im[p] * im[p]); }
      lm[k] = Math.log(v + 1e-7);
    }
    const o = new Float32Array(NCEP);
    for (let i = 0; i < NCEP; i++) { let v = 0; for (let k = 0; k < NMEL; k++) v += dct[i][k] * lm[k]; o[i] = v; }
    c.push(o);
  }
  return { c, e, f0: pitch(x, n), n };
}

/** Cao độ bằng tự tương quan chuẩn hóa, có bước nối đường (Viterbi) để tránh nhảy quãng tám */
export function pitch(x: Float32Array, n: number): Float32Array {
  // hạ mẫu còn 8 kHz cho nhẹ
  const y = new Float32Array(x.length >> 1);
  for (let i = 0; i < y.length; i++) y[i] = (x[2 * i] + x[2 * i + 1]) / 2;
  const sr = SR / 2, hop = HOP / 2, W = 320, lo = Math.floor(sr / 450), hi = Math.ceil(sr / 65);
  let peak = 0;
  for (const v of y) peak = Math.max(peak, Math.abs(v));
  type Cand = { p: number; s: number };
  const frames: Cand[][] = [];
  for (let t = 0; t < n; t++) {
    const s0 = Math.max(0, t * hop + 100 - W / 2);
    const cand: Cand[] = [{ p: 0, s: 0.42 }];
    let e0 = 0;
    for (let i = 0; i < W; i++) { const v = y[s0 + i] || 0; e0 += v * v; }
    if (Math.sqrt(e0 / W) > peak * 0.03 && e0 > 0) {
      const r = new Float32Array(hi + 2);
      let e1 = 0;
      for (let i = 0; i < W; i++) { const v = y[s0 + lo - 1 + i] || 0; e1 += v * v; }
      for (let l = lo - 1; l <= hi + 1; l++) {
        let s = 0;
        for (let i = 0; i < W; i++) s += (y[s0 + i] || 0) * (y[s0 + l + i] || 0);
        r[l] = s / Math.sqrt(e0 * e1 + 1e-12);
        const o = y[s0 + l] || 0, nw = y[s0 + l + W] || 0;
        e1 = Math.max(1e-9, e1 - o * o + nw * nw);
      }
      for (let l = lo; l <= hi; l++) {
        if (r[l] > 0.4 && r[l] >= r[l - 1] && r[l] > r[l + 1]) {
          const d = r[l - 1] - 2 * r[l] + r[l + 1];
          const off = d ? (0.5 * (r[l - 1] - r[l + 1])) / d : 0;
          cand.push({ p: sr / (l + off), s: r[l] - 0.0006 * l });
        }
      }
      cand.sort((a, b) => b.s - a.s);
      cand.length = Math.min(cand.length, 6);
      if (!cand.some((q) => q.p === 0)) cand.push({ p: 0, s: 0.42 });
    }
    frames.push(cand);
  }
  let score = frames[0].map((q) => q.s);
  const back: number[][] = [];
  for (let t = 1; t < n; t++) {
    const b: number[] = [];
    const ns = frames[t].map((q) => {
      let best = -1e9, bi = 0;
      frames[t - 1].forEach((o, i) => {
        let pen = 0;
        if (q.p && o.p) pen = 0.9 * Math.abs(Math.log2(q.p / o.p));
        else if (q.p || o.p) pen = 0.12;
        const v = score[i] - pen;
        if (v > best) { best = v; bi = i; }
      });
      b.push(bi);
      return best + q.s;
    });
    back.push(b);
    score = ns;
  }
  const out = new Float32Array(n);
  let k = score.indexOf(Math.max(...score));
  for (let t = n - 1; t >= 0; t--) {
    out[t] = frames[t][k].p;
    if (t) k = back[t - 1][k];
  }
  return out;
}

/** đoạn có tiếng: bỏ lặng đầu cuối. Trả về chỉ số khung [a, b) */
export function voicedRange(f: Feat): [number, number] {
  const s = Array.from(f.e).sort((a, b) => a - b);
  const top = s[Math.floor(s.length * 0.95)], floor = s[Math.floor(s.length * 0.1)];
  const th = Math.max(top - 32, floor + Math.min(8, (top - floor) * 0.3));
  let a = 0, b = f.n;
  const on = (t: number) => f.e[t] > th;
  while (a < b - 3 && !(on(a) && on(a + 1) && on(a + 2))) a++;
  while (b > a + 3 && !(on(b - 1) && on(b - 2) && on(b - 3))) b--;
  return [Math.max(0, a - 2), Math.min(f.n, b + 2)];
}

function normed(f: Feat, a: number, b: number): Float32Array[] {
  const D = NCEP + 1, n = b - a;
  const mean = new Float32Array(D), sd = new Float32Array(D);
  const rows: Float32Array[] = [];
  const emax = Math.max(...f.e.subarray(a, b));
  for (let t = a; t < b; t++) {
    const r = new Float32Array(D);
    for (let i = 1; i < NCEP; i++) r[i] = f.c[t][i];
    r[0] = Math.max(-45, f.e[t] - emax) / 10;
    // sai phân năng lượng giúp bắt âm ngắt
    r[NCEP] = ((f.e[Math.min(b - 1, t + 2)] - f.e[Math.max(a, t - 2)]) || 0) / 10;
    rows.push(r);
  }
  for (const r of rows) for (let i = 0; i < D; i++) mean[i] += r[i] / n;
  for (const r of rows) for (let i = 0; i < D; i++) sd[i] += (r[i] - mean[i]) ** 2 / n;
  for (const r of rows)
    for (let i = 0; i < D; i++) r[i] = ((r[i] - (i ? mean[i] : 0)) / (i ? Math.sqrt(sd[i]) + 0.3 : 1)) * (i === 0 ? 0.8 : i === NCEP ? 0.5 : i < 8 ? 1 : 0.6);
  return rows;
}

/** DTW: trả về cho mỗi khung giọng mẫu -> khung giọng bạn, cùng độ lệch theo khung */
export function align(ref: Feat, usr: Feat, ra: [number, number], ub: [number, number]) {
  const A = normed(ref, ...ra), B = normed(usr, ...ub);
  const n = A.length, m = B.length, W = m + 1;
  const D = new Float32Array((n + 1) * W).fill(1e9), P = new Uint8Array((n + 1) * W);
  const dist = (i: number, j: number) => { let s = 0; const p = A[i], q = B[j]; for (let k = 0; k < p.length; k++) { const d = p[k] - q[k]; s += d * d; } return Math.sqrt(s); };
  D[0] = 0;
  const slope = m / n, band = Math.max(25, 0.35 * m);
  for (let i = 1; i <= n; i++) {
    const c = i * slope;
    for (let j = Math.max(1, Math.floor(c - band)); j <= Math.min(m, Math.ceil(c + band)); j++) {
      const d = dist(i - 1, j - 1), k = i * W + j;
      const a = D[k - W - 1] + d, b = D[k - W] + d * 1.08 + 0.15, e = D[k - 1] + d * 1.08 + 0.15;
      if (a <= b && a <= e) { D[k] = a; P[k] = 0; } else if (b <= e) { D[k] = b; P[k] = 1; } else { D[k] = e; P[k] = 2; }
    }
  }
  const map = new Float32Array(n), cnt = new Float32Array(n), cost = new Float32Array(n);
  let i = n, j = m;
  while (i > 0 && j > 0) {
    map[i - 1] += j - 1; cnt[i - 1]++; cost[i - 1] += dist(i - 1, j - 1);
    const p = P[i * W + j];
    if (p === 0) { i--; j--; } else if (p === 1) i--; else j--;
  }
  for (let k = 0; k < n; k++) { map[k] = cnt[k] ? map[k] / cnt[k] : k ? map[k - 1] : 0; cost[k] = cnt[k] ? cost[k] / cnt[k] : 0; }
  return { map, cost };
}

/** độ lệch trung bình khi ép hai bản có cùng độ dài và chỉ cho co giãn ít */
function tightCost(A: Float32Array[], B: Float32Array[]): number {
  const n = B.length;
  // kéo A về đúng số khung của B
  const X = Array.from({ length: n }, (_, i) => A[Math.min(A.length - 1, Math.round((i * (A.length - 1)) / Math.max(1, n - 1)))]);
  const band = Math.max(3, Math.round(n * 0.09)), W = n + 1;
  const D = new Float32Array(W * W).fill(1e9);
  D[0] = 0;
  for (let i = 1; i <= n; i++)
    for (let j = Math.max(1, i - band); j <= Math.min(n, i + band); j++) {
      let v = 0;
      const p = X[i - 1], q = B[j - 1];
      for (let k = 0; k < p.length; k++) { const d = p[k] - q[k]; v += d * d; }
      v = Math.sqrt(v);
      D[i * W + j] = Math.min(D[(i - 1) * W + j - 1] + v, D[(i - 1) * W + j] + v * 0.75 + 0.6, D[i * W + j - 1] + v * 0.75 + 0.6);
    }
  return D[n * W + n] / n;
}

/**
 * Bạn đọc đủ nhịp i hay bỏ mất nó? So bản ghi với giọng mẫu đầy đủ và giọng mẫu đã cắt nhịp đó.
 * Số dương: giống bản bị cắt hơn, tức là thiếu nhịp.
 */
export function missing(ref: Feat, usr: Feat, seg: [number, number][], i: number, T = transfer(ref, usr, seg)): number {
  // câu dài thì chỉ xét vài nhịp quanh chỗ cần kiểm tra
  const lo = Math.max(0, i - 2), hi = Math.min(seg.length - 1, i + 2);
  const whole = lo === 0 && hi === seg.length - 1;
  const fr = (s: number) => Math.round((s * SR) / HOP);
  const ra: [number, number] = whole ? T.ra : [fr(seg[lo][0]), Math.min(ref.n, fr(seg[hi][1]))];
  const ub: [number, number] = whole ? T.ub : [fr(T.seg[lo][0]), Math.min(usr.n, fr(T.seg[hi][1]))];
  if (ub[1] - ub[0] < 6 || ra[1] - ra[0] < 6) return 0;
  const A = normed(ref, ...ra), B = normed(usr, ...ub);
  const a = fr(seg[i][0]) - ra[0], b = fr(seg[i][1]) - ra[0];
  const cut = A.filter((_, t) => t < a || t >= b);
  if (cut.length < 5) return 0;
  return tightCost(A, B) - tightCost(cut, B);
}

/** bản ghi co giãn vài mức, bù khác biệt độ dài ống phát âm giữa nam và nữ */
export function voices(x: Float32Array): Feat[] {
  return [0.87, 1, 1.15].map((k) => {
    if (k === 1) return features(x);
    const y = new Float32Array(Math.max(1, Math.floor(x.length / k) - 1));
    for (let i = 0; i < y.length; i++) { const t = i * k, j = Math.floor(t); y[i] = x[j] + ((x[j + 1] ?? 0) - x[j]) * (t - j); }
    return features(y);
  });
}
/**
 * Có đúng là từ/câu này không? So độ lệch với mẫu và độ lệch với vài từ khác.
 * Dưới 0.9 là đúng, quanh 1 trở lên là giống từ khác không kém gì từ này.
 */
export function unlike(ref: Feat, usr: Feat[], bank: Feat[], seg?: [number, number][]): number {
  const cut = (f: Feat) => normed(f, ...voicedRange(f)), ra = voicedRange(ref), A = cut(ref), B = usr.map(cut);
  const dec = bank.map(cut);
  if (seg) {
    // câu có ít mẫu khác để so nên đảo thứ tự các nhịp của chính nó
    const fr = (s: number) => Math.max(0, Math.min(A.length, Math.round((s * SR) / HOP) - ra[0]));
    const parts = seg.map(([a, b]) => A.slice(fr(a), fr(b))), h = Math.ceil(parts.length / 2);
    dec.push(parts.slice().reverse().flat(), [...parts.slice(h), ...parts.slice(0, h)].flat());
  }
  const far = (X: Float32Array[]) => Math.min(...B.map((b) => tightCost(X, b)));
  const use = dec.filter((d) => d.length > 4);
  return use.length ? far(A) / (use.reduce((s, d) => s + far(d), 0) / use.length) : 0;
}
export const OFF = 0.97;
/** hạ điểm khi bản đọc không giống từ/câu cần đọc */
export function settle(r: Result, z: number): Result {
  if (!r.heard) return r;
  const f = Math.max(0.35, Math.min(1, 1 - (z - 0.9) * 7));
  return { ...r, off: z > OFF, soundScore: r.soundScore * f, score: Math.round(r.score * f) };
}

const st = (f: number) => 12 * Math.log2(f / 100);
const median = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

export interface Mora { k: string; ok: boolean; why?: "ngan" | "dai" | "cao" | "thap" | "am"; dur: number; ref: number; p: number }
export interface Result {
  score: number;
  moras: Mora[];
  /** đường cao độ đã quy về cùng thang, x theo nhịp (0..số nhịp), y theo nửa cung */
  mine: [number, number][];
  model: [number, number][];
  pitchScore: number;
  rhythmScore: number;
  soundScore: number;
  heard: boolean;
  /** nghe giống một từ khác hơn */
  off?: boolean;
  bounds: number[];
}

/** mốc nhịp của giọng mẫu -> mốc nhịp trong bản ghi khác (tính bằng giây) */
export function transfer(ref: Feat, usr: Feat, seg: [number, number][]) {
  const ra = voicedRange(ref), ub = voicedRange(usr);
  const { map, cost } = align(ref, usr, ra, ub);
  const at = (s: number) => {
    const t = Math.min(map.length - 1, Math.max(0, Math.round((s * SR) / HOP) - ra[0]));
    return ((map[t] + ub[0]) * HOP) / SR;
  };
  const out: [number, number][] = seg.map(([a, b]) => [at(a), at(b)]);
  out[0][0] = (ub[0] * HOP) / SR;
  out[out.length - 1][1] = (ub[1] * HOP) / SR;
  return { seg: out, cost, ra, ub };
}

/** cao độ đại diện từng nhịp (nửa cung). Nhịp vô thanh trả NaN */
export function moraPitch(f: Feat, seg: [number, number][]): number[] {
  return seg.map(([a, b]) => {
    const i = Math.round((a * SR) / HOP), j = Math.max(i + 1, Math.round((b * SR) / HOP));
    const v: number[] = [];
    // phần sau của nhịp phản ánh nguyên âm rõ hơn
    for (let t = Math.floor(i + (j - i) * 0.3); t < j && t < f.n; t++) if (f.f0[t] > 0) v.push(st(f.f0[t]));
    return v.length >= 2 ? median(v) : NaN;
  });
}

/** đoán kiểu trọng âm của một từ đứng riêng từ cao độ các nhịp; 0 gộp cả kiểu bằng và cao cuối */
export function guessAccent(p: number[]): { acc: number; conf: number } {
  const n = p.length;
  let best = 0, bs = -1e9, second = -1e9;
  for (let a = 0; a < n; a++) {
    const t = p.map((_, i) => (a === 1 ? (i === 0 ? 1 : 0) : i > 0 && (a === 0 || i < a) ? 1 : 0));
    const s = fit(p, t);
    if (s > bs) { second = bs; bs = s; best = a; } else if (s > second) second = s;
  }
  return { acc: best, conf: bs - second };
}

/** mức khớp giữa cao độ đo được và mẫu thấp/cao, có trừ độ trôi xuống tự nhiên của giọng */
function fit(p: number[], t: number[]): number {
  const idx = p.map((v, i) => (Number.isNaN(v) ? -1 : i)).filter((i) => i >= 0);
  if (idx.length < 2) return 0;
  const drift = 0.35;
  const y = idx.map((i) => p[i] + drift * i), z = idx.map((i) => t[i]);
  const my = y.reduce((a, b) => a + b, 0) / y.length, mz = z.reduce((a, b) => a + b, 0) / z.length;
  // độ chênh cao-thấp đặt trước 4 nửa cung
  let e = 0;
  for (let i = 0; i < y.length; i++) e += (y[i] - my - 4 * (z[i] - mz)) ** 2;
  return -Math.sqrt(e / y.length);
}

/** đường cao độ lý thuyết (nửa cung) từ mẫu thấp/cao; cùng công thức với data/jt.py */
export function template(hl: number[], ph: number[] = hl.map(() => 1)): number[] {
  let down = 0, k = 0, fell = false;
  return hl.map((h, i) => {
    if (i && ph[i] !== ph[i - 1]) { down = Math.min(3, down + (fell ? 1.3 : 0.4)); k = 0; fell = false; }
    if (k && !h && hl[i - 1]) fell = true;
    const v = (h ? 4.2 - 0.12 * k : fell ? -2.6 - 0.15 * k : -0.6) - down;
    k++;
    return v;
  });
}

export function assess(ref: Feat, usr: Feat, seg0: [number, number][], kana: string[], hl: number[] | null, single = false, ph?: number[], v0?: number): Result {
  // bộ giải mã mp3 của mỗi trình duyệt lệch nhau vài chục ms, nên dò lại điểm bắt đầu
  const sh = v0 === undefined ? 0 : (voicedRange(ref)[0] * HOP) / SR - v0;
  const seg = Math.abs(sh) > 0.005 && Math.abs(sh) < 0.12 ? seg0.map(([a, b]) => [a + sh, b + sh] as [number, number]) : seg0;
  const n = seg.length;
  const T = transfer(ref, usr, seg);
  const uDur = T.seg.map(([a, b]) => Math.max(0.01, b - a)), rDur = seg.map(([a, b]) => b - a);
  const span = usr.n ? (T.ub[1] - T.ub[0]) * HOP / SR : 0;
  const loud = Math.max(...usr.e) > -48;
  const rSpan = seg[n - 1][1] - seg[0][0];
  const heard = loud && span > 0.12 && span > rSpan * 0.25;
  const ratio = median(uDur.map((d, i) => d / rDur[i])) || 1;

  const rp = hl ? template(hl, ph) : moraPitch(ref, seg);
  // giọng thật trôi xuống dần, bù lại một chút trước khi so
  const up = moraPitch(usr, T.seg).map((v, i) => v + 0.3 * i);
  // người Nhật cũng hay nâng nhịp đầu khi nhịp hai là trường âm hay ん, và hạ nhẹ ở nhịp cuối: nới tay ở hai chỗ đó
  const limit = (i: number) => {
    if (!hl) return 99;
    if (i === 0 && hl[0] === 0) return /^[ーん]$/.test(kana[1] || "") ? 99 : 4.8;
    if (i === n - 1 && hl[i] === 1) return 4.8;
    return single ? 3 : 3.6;
  };
  // quy cao độ hai giọng về cùng thang bằng trung bình các nhịp cùng có tiếng
  const both = rp.map((_, i) => i).filter((i) => !Number.isNaN(rp[i]) && !Number.isNaN(up[i]));
  const mr = both.reduce((s, i) => s + rp[i], 0) / (both.length || 1), mu = both.reduce((s, i) => s + up[i], 0) / (both.length || 1);
  const sdOf = (a: number[], m: number) => Math.sqrt(both.reduce((s, i) => s + (a[i] - m) ** 2, 0) / (both.length || 1));
  const sr = sdOf(rp, mr), su = sdOf(up, mu);
  const g = su > 0.8 ? Math.min(1.8, Math.max(0.6, sr / su)) : 1;
  const nu = up.map((v) => (v - mu) * g), nr = rp.map((v) => v - mr);

  const soundOf = seg.map(([a, b]) => {
    const i = Math.max(0, Math.round((a * SR) / HOP) - T.ra[0]), j = Math.min(T.cost.length, Math.max(i + 1, Math.round((b * SR) / HOP) - T.ra[0]));
    let s = 0; for (let t = i; t < j; t++) s += T.cost[t];
    return s / Math.max(1, j - i);
  });

  const long = (k: string) => /^[ーっ]$/.test(k);
  const moras: Mora[] = kana.map((k, i) => {
    const rel = uDur[i] / rDur[i] / ratio;
    let why: Mora["why"];
    if (heard && i > 0 && long(k) && missing(ref, usr, seg, i, T) > (k === "っ" ? 0.03 : 0.05)) why = "ngan";
    else if (!long(k) && i < n - 1 && rel > 2.3 && uDur[i] > 0.24) why = "dai";
    else if (hl && !Number.isNaN(nu[i]) && !Number.isNaN(nr[i]) && both.length > 1) {
      const d = nu[i] - nr[i], lim = limit(i);
      if (hl[i] === 1 && d < -lim) why = "thap";
      else if (hl[i] === 0 && d > lim) why = "cao";
    }
    if (!why && soundOf[i] > 5.2) why = "am";
    return { k, ok: !why, why, dur: uDur[i], ref: rDur[i] * ratio, p: nu[i] };
  });

  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  const rmse = both.length ? Math.sqrt(both.reduce((s, i) => s + Math.max(0, Math.abs(nu[i] - nr[i]) * (3 / Math.max(3, limit(i))) - 0.8) ** 2, 0) / both.length) : 2;
  const pitchScore = clamp(103 - rmse * 30);
  const rh = uDur.reduce((s, d, i) => s + Math.min(1.4, Math.abs(Math.log2(d / rDur[i] / ratio))), 0) / n;
  const rhythmScore = clamp(115 - rh * 70 - 14 * moras.filter((m) => m.why === "ngan").length);
  const snd = soundOf.reduce((a, b) => a + b, 0) / n;
  const soundScore = clamp(100 - Math.max(0, snd - 2.6) * 32);
  const score = heard ? Math.round(clamp(0.3 * pitchScore + 0.3 * rhythmScore + 0.4 * soundScore)) : 0;

  const curve = (f: Feat, sg: [number, number][], m: number, k: number): [number, number][] => {
    const out: [number, number][] = [];
    sg.forEach(([a, b], i) => {
      const s = Math.round((a * SR) / HOP), e = Math.max(s + 1, Math.round((b * SR) / HOP));
      for (let t = s; t < e; t += 2) if (f.f0[t] > 0) out.push([i + (t - s) / (e - s), (st(f.f0[t]) - m) * k]);
    });
    return out;
  };
  return {
    score, moras, pitchScore, rhythmScore, soundScore, heard,
    mine: curve(usr, T.seg, mu - 0.3 * n / 2, g), model: hl ? rp.flatMap((v, i) => [[i + 0.3, v - mr], [i + 0.8, v - 0.15 - mr]] as [number, number][]) : curve(ref, seg, mr, 1),
    bounds: T.seg.map((s) => s[0]),
  };
}
