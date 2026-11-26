// Regresión lineal múltiple por mínimos cuadrados, con matrices.
//
// Con k variables independientes el modelo es
//
//   ŷ = b₀ + b₁x₁ + b₂x₂ + … + bₖxₖ
//
// y los coeficientes salen, como en el libro, de
//
//   b = (XᵀX)⁻¹ Xᵀy
//
// donde X tiene una columna de unos (para b₀) y una columna por variable.
// La matriz C = (XᵀX)⁻¹ se reutiliza después: su diagonal da los errores
// estándar de cada coeficiente y sirve para los intervalos de predicción.
//
// La variación de y se parte igual que en la regresión simple:
//   STC = SCR + SCE,   con gl  n − 1 = k + (n − k − 1)

import { invT, cdfT } from "./tstudent";
import { criticalF, sfF } from "./fisher";

export type Matriz = number[][];

// ── Álgebra de matrices ─────────────────────────────────

export function transpuesta(A: Matriz): Matriz {
  if (A.length === 0) return [];
  return A[0].map((_, j) => A.map(fila => fila[j]));
}

export function multiplicar(A: Matriz, B: Matriz): Matriz {
  return A.map(fila =>
    B[0].map((_, j) => fila.reduce((s, a, k) => s + a * B[k][j], 0)),
  );
}

/**
 * Inversa por Gauss-Jordan con pivoteo parcial. Antes de invertir, la matriz
 * se escala para que su diagonal valga 1: así una variable en miles y otra en
 * décimas no confunden la detección de una matriz singular. Devuelve null si
 * la matriz no tiene inversa.
 */
export function invertir(A: Matriz): Matriz | null {
  const n = A.length;
  const d = A.map((fila, i) => Math.sqrt(Math.abs(fila[i])));
  if (d.some(v => !(v > 0) || !Number.isFinite(v))) return null;

  // M = D⁻¹ A D⁻¹, aumentada con la identidad.
  const M = A.map((fila, i) => [
    ...fila.map((a, j) => a / (d[i] * d[j])),
    ...fila.map((_, j) => (i === j ? 1 : 0)),
  ]);

  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[piv][c])) piv = i;
    if (Math.abs(M[piv][c]) < 1e-10) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    const p = M[c][c];
    for (let j = 0; j < 2 * n; j++) M[c][j] /= p;
    for (let i = 0; i < n; i++) {
      if (i === c) continue;
      const f = M[i][c];
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) M[i][j] -= f * M[c][j];
    }
  }
  // A⁻¹ = D⁻¹ M⁻¹ D⁻¹
  return M.map((fila, i) => fila.slice(n).map((v, j) => v / (d[i] * d[j])));
}

// ── Modelo ──────────────────────────────────────────────

export interface DatoMultiple {
  etiqueta: string;
  /** x₁, x₂, …, xₖ de esta observación */
  xs: number[];
  y: number;
}

export interface FilaMultiple extends DatoMultiple {
  yGorro: number;
  /** eᵢ = yᵢ − ŷᵢ */
  residuo: number;
  residuo2: number;
  /** (ŷᵢ − ȳ)² */
  explicado2: number;
  /** (yᵢ − ȳ)² */
  total2: number;
  /** hᵢᵢ = xᵢᵀ C xᵢ: qué tan lejos está el dato del centro de las x */
  palanca: number;
}

export interface ResultadoMultiple {
  ok: boolean;
  error?: string;
  n: number;
  /** Número de variables independientes */
  k: number;
  filas: FilaMultiple[];
  /** n × (k + 1), con la columna de unos */
  X: Matriz;
  XtX: Matriz;
  /** (k + 1) × 1 */
  Xty: Matriz;
  /** C = (XᵀX)⁻¹ */
  inversa: Matriz;
  /** b₀, b₁, …, bₖ */
  b: number[];
  mediaY: number;
  mediasX: number[];
  minX: number[];
  maxX: number[];
  STC: number;
  SCR: number;
  SCE: number;
  glRegresion: number;
  glError: number;
  glTotal: number;
  CMR: number;
  CME: number;
  F: number;
  valorP: number;
  /** Coeficiente de correlación múltiple R = √R² */
  R: number;
  R2: number;
  R2Ajustado: number;
  /** s = √CME */
  errorTipico: number;
  /** Error estándar de cada coeficiente: s·√cⱼⱼ */
  ee: number[];
  t: number[];
  p: number[];
  /** Correlación entre cada par de variables x (k × k) */
  correlacionesX: Matriz;
  /** Factor de inflación de la varianza de cada x */
  vif: number[];
  /** Palanca máxima de los datos, para detectar extrapolación oculta */
  palancaMax: number;
}

const VACIO: ResultadoMultiple = {
  ok: false, n: 0, k: 0, filas: [], X: [], XtX: [], Xty: [], inversa: [], b: [],
  mediaY: NaN, mediasX: [], minX: [], maxX: [],
  STC: NaN, SCR: NaN, SCE: NaN, glRegresion: 0, glError: NaN, glTotal: NaN,
  CMR: NaN, CME: NaN, F: NaN, valorP: NaN, R: NaN, R2: NaN, R2Ajustado: NaN, errorTipico: NaN,
  ee: [], t: [], p: [], correlacionesX: [], vif: [], palancaMax: NaN,
};

function cociente(num: number, den: number): number {
  if (den > 0) return num / den;
  if (num === 0) return NaN;
  return num > 0 ? Infinity : -Infinity;
}

function pDosColas(t: number, gl: number): number {
  if (!Number.isFinite(t)) return Number.isNaN(t) ? NaN : 0;
  return 2 * (1 - cdfT(Math.abs(t), gl));
}

/** Forma cuadrática vᵀ C v. */
function cuadratica(C: Matriz, v: number[]): number {
  let s = 0;
  for (let i = 0; i < v.length; i++) for (let j = 0; j < v.length; j++) s += v[i] * C[i][j] * v[j];
  return s;
}

/**
 * Ajusta el modelo. `nombres` solo se usa para redactar los mensajes de error
 * con el nombre de la variable que causa el problema.
 */
export function calcularRegresionMultiple(datos: DatoMultiple[], nombres: string[] = []): ResultadoMultiple {
  const k = datos[0]?.xs.length ?? nombres.length;
  const validos = datos.filter(d => Number.isFinite(d.y) && d.xs.length === k && d.xs.every(Number.isFinite));
  const n = validos.length;
  const nombre = (j: number) => nombres[j]?.trim() || `x${"₁₂₃₄₅₆₇₈₉"[j] ?? j + 1}`;

  if (k < 1) return { ...VACIO, n, k, error: "Agrega al menos una variable independiente x." };
  if (n < k + 2) {
    return {
      ...VACIO, n, k,
      error: `Con ${k} ${k === 1 ? "variable" : "variables"} x hacen falta al menos ${k + 2} datos completos: el modelo tiene ${k + 1} coeficientes y se necesita al menos un dato más para poder medir el error. Ahora hay ${n}.`,
    };
  }

  const mediaY = validos.reduce((s, d) => s + d.y, 0) / n;
  const mediasX = Array.from({ length: k }, (_, j) => validos.reduce((s, d) => s + d.xs[j], 0) / n);
  const minX = mediasX.map((_, j) => Math.min(...validos.map(d => d.xs[j])));
  const maxX = mediasX.map((_, j) => Math.max(...validos.map(d => d.xs[j])));

  const constante = minX.findIndex((m, j) => m === maxX[j]);
  if (constante >= 0) {
    return {
      ...VACIO, n, k,
      error: `La variable ${nombre(constante)} vale lo mismo en todos los datos, así que no aporta información para explicar y. Quítala o revisa sus valores.`,
    };
  }

  const X = validos.map(d => [1, ...d.xs]);
  const yCol = validos.map(d => [d.y]);
  const Xt = transpuesta(X);
  const XtX = multiplicar(Xt, X);
  const Xty = multiplicar(Xt, yCol);
  const inversa = invertir(XtX);

  if (!inversa) {
    return {
      ...VACIO, n, k, X, XtX, Xty,
      error: "La matriz XᵀX no tiene inversa: alguna variable x se puede obtener exactamente a partir de las otras (por ejemplo, una columna repetida o una que es el doble de otra). Quita la variable que sobra.",
    };
  }

  const b = multiplicar(inversa, Xty).map(f => f[0]);

  let STC = 0, SCR = 0, sceBruta = 0;
  const filas: FilaMultiple[] = validos.map((d, i) => {
    const yGorro = X[i].reduce((s, x, j) => s + x * b[j], 0);
    const residuo = d.y - yGorro;
    const fila = {
      ...d, yGorro, residuo,
      residuo2: residuo * residuo,
      explicado2: (yGorro - mediaY) ** 2,
      total2: (d.y - mediaY) ** 2,
      palanca: cuadratica(inversa, X[i]),
    };
    STC += fila.total2; SCR += fila.explicado2; sceBruta += fila.residuo2;
    return fila;
  });
  const SCE = sceBruta < STC * 1e-14 ? 0 : sceBruta;

  const glRegresion = k;
  const glError = n - k - 1;
  const glTotal = n - 1;
  const CMR = SCR / glRegresion;
  const CME = SCE / glError;
  const F = cociente(CMR, CME);
  const valorP = F === Infinity ? 0 : Number.isFinite(F) ? sfF(F, glRegresion, glError) : NaN;

  const R2 = STC > 0 ? SCR / STC : NaN;
  const R = Math.sqrt(R2);
  const R2Ajustado = STC > 0 ? 1 - (SCE / glError) / (STC / glTotal) : NaN;
  const errorTipico = Math.sqrt(CME);

  const ee = b.map((_, j) => errorTipico * Math.sqrt(inversa[j][j]));
  const t = b.map((bj, j) => cociente(bj, ee[j]));
  const p = t.map(tj => pDosColas(tj, glError));

  // Correlaciones entre las x y VIF: el VIF de cada x es el elemento de la
  // diagonal de la inversa de la matriz de correlaciones, que equivale a
  // 1 / (1 − R²ⱼ), con R²ⱼ la de explicar xⱼ con las demás x.
  const sxx = mediasX.map((m, j) => validos.reduce((s, d) => s + (d.xs[j] - m) ** 2, 0));
  const correlacionesX = mediasX.map((mi, i) =>
    mediasX.map((mj, j) => {
      if (i === j) return 1;
      const sxy = validos.reduce((s, d) => s + (d.xs[i] - mi) * (d.xs[j] - mj), 0);
      return sxy / Math.sqrt(sxx[i] * sxx[j]);
    }),
  );
  const invCorr = k === 1 ? [[1]] : invertir(correlacionesX);
  const vif = mediasX.map((_, j) => (invCorr ? invCorr[j][j] : Infinity));

  return {
    ok: true, n, k, filas, X, XtX, Xty, inversa, b,
    mediaY, mediasX, minX, maxX,
    STC, SCR, SCE, glRegresion, glError, glTotal, CMR, CME, F, valorP,
    R, R2, R2Ajustado, errorTipico, ee, t, p,
    correlacionesX, vif,
    palancaMax: Math.max(...filas.map(f => f.palanca)),
  };
}

export function tCriticoMultiple(r: ResultadoMultiple, alpha: number): number {
  return invT(1 - alpha / 2, r.glError);
}

export function fCriticoMultiple(r: ResultadoMultiple, alpha: number): number {
  return criticalF(alpha, r.glRegresion, r.glError);
}

export interface PrediccionMultiple {
  x0: number[];
  yGorro: number;
  /** h = x₀ᵀ (XᵀX)⁻¹ x₀ */
  h: number;
  eeMedia: number;
  eePrediccion: number;
  confianza: [number, number];
  prediccion: [number, number];
  /** Índices de las variables cuyo valor queda fuera del rango observado */
  fueraDeRango: number[];
  /** Cada valor está dentro de su rango, pero la combinación se aleja de los datos */
  extrapolacionOculta: boolean;
}

/**
 * Estima y para unos valores x₀ = (x₁, …, xₖ) con sus dos intervalos.
 * En regresión múltiple, h = x₀ᵀ C x₀ hace el papel de 1/n + (x₀ − x̄)²/Sxx.
 */
export function predecirMultiple(r: ResultadoMultiple, x0: number[], tCritico: number): PrediccionMultiple {
  const v = [1, ...x0];
  const yGorro = v.reduce((s, x, j) => s + x * r.b[j], 0);
  const h = cuadratica(r.inversa, v);
  const eeMedia = r.errorTipico * Math.sqrt(h);
  const eePrediccion = r.errorTipico * Math.sqrt(1 + h);
  const fueraDeRango = x0.map((x, j) => (x < r.minX[j] || x > r.maxX[j] ? j : -1)).filter(j => j >= 0);
  return {
    x0, yGorro, h, eeMedia, eePrediccion,
    confianza: [yGorro - tCritico * eeMedia, yGorro + tCritico * eeMedia],
    prediccion: [yGorro - tCritico * eePrediccion, yGorro + tCritico * eePrediccion],
    fueraDeRango,
    extrapolacionOculta: fueraDeRango.length === 0 && h > r.palancaMax * 1.0000001,
  };
}

// ── Pegar desde Excel ───────────────────────────────────

/** Marca de variable al final de un encabezado: "y", ", x1", "(x₂)", ": X 3"… */
const MARCA = /(?:^|[\s,;:(])\s*([xy])\s*([0-9₀-₉]?)\s*\)?\s*$/i;

function leerNum(raw: string): number {
  let s = raw.trim().replace(/[$€\s]/g, "");
  if (s === "") return NaN;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export interface TablaPegada {
  /** Cuántas columnas numéricas tiene cada renglón de datos */
  columnas: number;
  /** Nombre de cada columna numérica (vacío si no venía encabezado) */
  nombres: string[];
  /** Columna que los encabezados marcan como y; si no hay marca, la última */
  columnaY: number;
  /** Si la columna y salió de una marca en el encabezado */
  yMarcada: boolean;
  /** Papel propuesto para cada columna; la página deja cambiarlo */
  roles: RolColumna[];
  filas: { etiqueta: string; valores: string[] }[];
}

export type RolColumna = "x" | "y" | "omitir";

/**
 * Lee filas copiadas de Excel con varias columnas numéricas. Las celdas de
 * texto al inicio de cada renglón se toman como etiqueta. Si hay un renglón de
 * encabezados (separado por tabuladores), da los nombres de las columnas y,
 * si alguno termina en "y" o "x1", indica cuál es cuál.
 */
export function leerTablaMultiple(texto: string): TablaPegada | null {
  const lineas = texto.split(/\r?\n/).filter(l => l.trim());
  const partir = (l: string) =>
    (l.includes("\t") ? l.split("\t") : l.split(/;|\s{2,}|\s(?=[-$\d])/)).map(c => c.trim()).filter(c => c !== "");
  const numericasAlFinal = (celdas: string[]) => {
    let m = 0;
    while (m < celdas.length && Number.isFinite(leerNum(celdas[celdas.length - 1 - m]))) m++;
    return m;
  };

  const analizadas = lineas.map(l => ({ linea: l, celdas: partir(l) })).map(a => ({ ...a, m: numericasAlFinal(a.celdas) }));
  const datos = analizadas.filter(a => a.m >= 2);
  if (datos.length === 0) return null;

  // El número de columnas es el más común entre los renglones de datos.
  const frecuencia = new Map<number, number>();
  for (const d of datos) frecuencia.set(d.m, (frecuencia.get(d.m) ?? 0) + 1);
  const columnas = [...frecuencia.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];

  const filas: TablaPegada["filas"] = [];
  for (const d of datos) {
    if (d.m < columnas) continue;
    const valores = d.celdas.slice(-columnas).map(v => v.replace(/[$\s]/g, ""));
    const etiqueta = d.celdas.slice(0, -columnas).join(" ");
    if (/^(promedio|suma|sumatoria|total|media|Σ)/i.test(etiqueta)) continue;
    filas.push({ etiqueta, valores });
  }

  // Encabezados: el último renglón sin datos antes del primer dato.
  let nombres = Array.from({ length: columnas }, () => "");
  let columnaY = columnas - 1;
  let yMarcada = false;
  const iPrimerDato = analizadas.findIndex(a => a.m >= 2);
  const cabecera = iPrimerDato > 0 ? analizadas[iPrimerDato - 1] : null;
  if (cabecera && cabecera.linea.includes("\t")) {
    const celdas = cabecera.linea.split("\t").map(c => c.trim());
    while (celdas.length && celdas[celdas.length - 1] === "") celdas.pop();
    if (celdas.length >= columnas) {
      const ult = celdas.slice(-columnas);
      const marcas = ult.map(c => c.match(MARCA)?.[1]?.toLowerCase() ?? null);
      nombres = ult.map(c => {
        const limpio = c.replace(MARCA, "").trim();
        return limpio.length > 1 ? limpio : "";
      });
      const iy = marcas.indexOf("y");
      if (iy >= 0) { columnaY = iy; yMarcada = true; }
    }
  }

  // Una primera columna 1, 2, 3, … es el número de observación, no una variable.
  const roles: RolColumna[] = nombres.map((_, c) => (c === columnaY ? "y" : "x"));
  const esConsecutivo = filas.length >= 3 && filas.every((f, i) => leerNum(f.valores[0]) === i + 1);
  if (columnas >= 3 && columnaY !== 0 && esConsecutivo) roles[0] = "omitir";

  return { columnas, nombres, columnaY, yMarcada, roles, filas };
}
