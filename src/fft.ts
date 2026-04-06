/**
 * Radix-2 Cooley-Tukey FFT.
 * Input length must be a power of 2.
 */

export function fft(
  inputReal: Float32Array<ArrayBuffer>,
): { real: Float32Array<ArrayBuffer>; imag: Float32Array<ArrayBuffer> } {
  const n = inputReal.length;
  const real = new Float32Array(n);
  const imag = new Float32Array(n);

  // Bit-reverse copy
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) {
    real[bitReverse(i, bits)] = inputReal[i];
  }

  // Butterfly computation
  for (let size = 2; size <= n; size *= 2) {
    const halfSize = size / 2;
    const angle = -2 * Math.PI / size;

    for (let i = 0; i < n; i += size) {
      for (let j = 0; j < halfSize; j++) {
        const cos = Math.cos(angle * j);
        const sin = Math.sin(angle * j);

        const idx1 = i + j;
        const idx2 = i + j + halfSize;

        const tReal = cos * real[idx2] - sin * imag[idx2];
        const tImag = sin * real[idx2] + cos * imag[idx2];

        real[idx2] = real[idx1] - tReal;
        imag[idx2] = imag[idx1] - tImag;
        real[idx1] += tReal;
        imag[idx1] += tImag;
      }
    }
  }

  return { real, imag };
}

export function magnitudeSpectrum(
  result: { real: Float32Array<ArrayBuffer>; imag: Float32Array<ArrayBuffer> },
): Float32Array<ArrayBuffer> {
  const n = result.real.length / 2; // only need first half (Nyquist)
  const mag = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    mag[i] = Math.sqrt(result.real[i] * result.real[i] + result.imag[i] * result.imag[i]);
  }
  return mag;
}

export function hanningWindow(size: number): Float32Array<ArrayBuffer> {
  const w = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    w[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / (size - 1)));
  }
  return w;
}

function bitReverse(x: number, bits: number): number {
  let result = 0;
  for (let i = 0; i < bits; i++) {
    result = (result << 1) | (x & 1);
    x >>= 1;
  }
  return result;
}
