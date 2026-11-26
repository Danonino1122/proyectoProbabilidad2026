// Regresión lineal simple por mínimos cuadrados.
//
// Se calcula "por desviaciones", igual que en la hoja de Excel de clase:
//
//   b₁ = Σ(xᵢ − x̄)(yᵢ − ȳ) / Σ(xᵢ − x̄)²        b₀ = ȳ − b₁·x̄
//
// y la variación de y se parte en dos, como en ANOVA:
//
//   STC = Σ(yᵢ − ȳ)²      total
//   SCR = Σ(ŷᵢ − ȳ)²      la que explica la recta
//   SCE = Σ(yᵢ − ŷᵢ)²     la que queda como error (residuos)
//
//   STC = SCR + SCE
//
// Con eso sale todo lo que da Excel en "Análisis de datos > Regresión": r, r²,
// r² ajustado, error típico, la tabla ANOVA y la tabla de coeficientes.

import { invT, cdfT } from "./tstudent";
import { criticalF, sfF } from "./fisher";

export interface PuntoEntrada {
  etiqueta: string;
  x: number;
  y: number;
}

/** Una fila de la tabla de cálculo. Los nombres siguen las columnas de clase. */
export interface FilaRegresion extends PuntoEntrada {
  /** xᵢ − x̄  ("Xi − prom x") */
  dx: number;
  /** yᵢ − ȳ  ("Yi − prom y") */
  dy: number;
  /** (xᵢ − x̄)(yᵢ − ȳ)  ("multiplicación") */
  producto: number;
  /** (xᵢ − x̄)² */
  dx2: number;
  /** ŷᵢ = b₀ + b₁xᵢ */
  yGorro: number;
  /** (ŷᵢ − ȳ)²: aporte de este punto a SCR */
  explicado2: number;
  /** (yᵢ − ȳ)²: aporte de este punto a STC */
  total2: number;
  /** eᵢ = yᵢ − ŷᵢ, el residuo */
  residuo: number;
  /** eᵢ²: aporte de este punto a SCE */
  residuo2: number;
}

export interface ResultadoRegresion {
  ok: boolean;
  error?: string;
  n: number;
  filas: FilaRegresion[];
  mediaX: number;
  mediaY: number;
  /** Σ(xᵢ − x̄)(yᵢ − ȳ) */
  Sxy: number;
  /** Σ(xᵢ − x̄)² */
  Sxx: number;
  b0: number;
  b1: number;
  STC: number;
  SCR: number;
  SCE: number;
  glRegresion: number;
  glError: number;
  glTotal: number;
  CMR: number;
  CME: number;
  F: number;
  /** P(F > F calculada). Excel en español lo llama "Valor crítico de F". */
  valorP: number;
  /** Coeficiente de correlación, con el signo de la pendiente */
  r: number;
  r2: number;
  r2Ajustado: number;
  /** s = √CME. Excel lo llama "Error típico". */
  errorTipico: number;
  eeB0: number;
  eeB1: number;
  tB0: number;
  tB1: number;
  pB0: number;
  pB1: number;
  minX: number;
  maxX: number;
}

const VACIO: ResultadoRegresion = {
  ok: false, n: 0, filas: [], mediaX: NaN, mediaY: NaN, Sxy: NaN, Sxx: NaN,
  b0: NaN, b1: NaN, STC: NaN, SCR: NaN, SCE: NaN,
  glRegresion: 1, glError: NaN, glTotal: NaN, CMR: NaN, CME: NaN, F: NaN, valorP: NaN,
  r: NaN, r2: NaN, r2Ajustado: NaN, errorTipico: NaN,
  eeB0: NaN, eeB1: NaN, tB0: NaN, tB1: NaN, pB0: NaN, pB1: NaN, minX: NaN, maxX: NaN,
};

/** Cociente que respeta el caso "error cero": un ajuste perfecto da t o F infinitas. */
function cociente(num: number, den: number): number {
  if (den > 0) return num / den;
  if (num === 0) return NaN;
  return num > 0 ? Infinity : -Infinity;
}

/** Valor p de dos colas para un estadístico t. */
function pDosColas(t: number, gl: number): number {
  if (!Number.isFinite(t)) return Number.isNaN(t) ? NaN : 0;
  return 2 * (1 - cdfT(Math.abs(t), gl));
}

export function calcularRegresion(puntos: PuntoEntrada[]): ResultadoRegresion {
  const validos = puntos.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  const n = validos.length;

  if (n < 3) {
    return {
      ...VACIO, n,
      error: "Hacen falta al menos 3 pares (x, y): con 2 puntos la recta pasa exacta por ambos y no queda nada con qué medir el error.",
    };
  }

  const mediaX = validos.reduce((s, p) => s + p.x, 0) / n;
  const mediaY = validos.reduce((s, p) => s + p.y, 0) / n;

  let Sxy = 0, Sxx = 0, STC = 0;
  for (const p of validos) {
    Sxy += (p.x - mediaX) * (p.y - mediaY);
    Sxx += (p.x - mediaX) ** 2;
    STC += (p.y - mediaY) ** 2;
  }

  if (!(Sxx > 0)) {
    return {
      ...VACIO, n,
      error: "Todos los valores de x son iguales, así que no hay forma de ver cómo cambia y cuando x cambia. La pendiente no se puede calcular.",
    };
  }

  const b1 = Sxy / Sxx;
  const b0 = mediaY - b1 * mediaX;

  const filas: FilaRegresion[] = validos.map(p => {
    const dx = p.x - mediaX;
    const dy = p.y - mediaY;
    const yGorro = b0 + b1 * p.x;
    const residuo = p.y - yGorro;
    return {
      ...p, dx, dy,
      producto: dx * dy,
      dx2: dx * dx,
      yGorro,
      explicado2: (yGorro - mediaY) ** 2,
      total2: dy * dy,
      residuo,
      residuo2: residuo * residuo,
    };
  });

  const SCR = filas.reduce((s, f) => s + f.explicado2, 0);
  // SCE se suma directo (no como STC − SCR) para que la verificación
  // STC = SCR + SCE de la página sea una comprobación de verdad.
  // Se limpia el ruido de redondeo cuando el ajuste es perfecto.
  const sceBruta = filas.reduce((s, f) => s + f.residuo2, 0);
  const SCE = sceBruta < STC * 1e-14 ? 0 : sceBruta;

  const glRegresion = 1;
  const glError = n - 2;
  const glTotal = n - 1;
  const CMR = SCR / glRegresion;
  const CME = SCE / glError;
  const F = cociente(CMR, CME);
  const valorP = F === Infinity ? 0 : Number.isFinite(F) ? sfF(F, glRegresion, glError) : NaN;

  // r² = SCR / STC. Si y no varía (STC = 0) la correlación no está definida.
  const r2 = STC > 0 ? SCR / STC : NaN;
  const r = STC > 0 ? Sxy / Math.sqrt(Sxx * STC) : NaN;
  const r2Ajustado = STC > 0 ? 1 - (SCE / glError) / (STC / glTotal) : NaN;

  const errorTipico = Math.sqrt(CME);
  const eeB1 = errorTipico / Math.sqrt(Sxx);
  const eeB0 = errorTipico * Math.sqrt(1 / n + (mediaX * mediaX) / Sxx);
  const tB1 = cociente(b1, eeB1);
  const tB0 = cociente(b0, eeB0);

  return {
    ok: true, n, filas, mediaX, mediaY, Sxy, Sxx, b0, b1,
    STC, SCR, SCE, glRegresion, glError, glTotal, CMR, CME, F, valorP,
    r, r2, r2Ajustado, errorTipico, eeB0, eeB1, tB0, tB1,
    pB0: pDosColas(tB0, glError),
    pB1: pDosColas(tB1, glError),
    minX: Math.min(...validos.map(p => p.x)),
    maxX: Math.max(...validos.map(p => p.x)),
  };
}

/** Valor crítico t_{α/2, n−2}, que usan los intervalos y la prueba de cada coeficiente. */
export function tCriticoRegresion(r: ResultadoRegresion, alpha: number): number {
  return invT(1 - alpha / 2, r.glError);
}

/** F_{α}(1, n−2) para la tabla ANOVA de la regresión. */
export function fCriticoRegresion(r: ResultadoRegresion, alpha: number): number {
  return criticalF(alpha, r.glRegresion, r.glError);
}

export interface Prediccion {
  x0: number;
  yGorro: number;
  /** Error estándar de la media de y en x₀ (para el intervalo de confianza) */
  eeMedia: number;
  /** Error estándar de una observación nueva en x₀ (para el intervalo de predicción) */
  eePrediccion: number;
  confianza: [number, number];
  prediccion: [number, number];
  /** x₀ cae fuera del rango de x observado */
  extrapola: boolean;
}

/**
 * Estima y en x₀ con sus dos intervalos:
 *  · Confianza: dónde está el PROMEDIO de y para todos los casos con x = x₀.
 *  · Predicción: dónde caerá UN caso individual con x = x₀. Es más ancho
 *    porque suma la variación propia de cada observación (el "1 +").
 */
export function predecir(r: ResultadoRegresion, x0: number, tCritico: number): Prediccion {
  const yGorro = r.b0 + r.b1 * x0;
  const h = 1 / r.n + (x0 - r.mediaX) ** 2 / r.Sxx;
  const eeMedia = r.errorTipico * Math.sqrt(h);
  const eePrediccion = r.errorTipico * Math.sqrt(1 + h);
  return {
    x0, yGorro, eeMedia, eePrediccion,
    confianza: [yGorro - tCritico * eeMedia, yGorro + tCritico * eeMedia],
    prediccion: [yGorro - tCritico * eePrediccion, yGorro + tCritico * eePrediccion],
    extrapola: x0 < r.minX || x0 > r.maxX,
  };
}

/** Lectura orientativa de |r|. Los cortes varían entre libros; estos son los más comunes. */
export function describirCorrelacion(r: number): { fuerza: string; sentido: string } {
  if (!Number.isFinite(r)) return { fuerza: "indefinida", sentido: "" };
  const a = Math.abs(r);
  const fuerza =
    a >= 0.9 ? "muy fuerte"
    : a >= 0.7 ? "fuerte"
    : a >= 0.5 ? "moderada"
    : a >= 0.3 ? "débil"
    : "muy débil";
  const sentido = r > 0 ? "positiva" : r < 0 ? "negativa" : "nula";
  return { fuerza, sentido };
}

/**
 * Lee un número tal como suele venir pegado de Excel: admite "$1,595",
 * "1,234.50", "3.5" y también coma decimal ("3,5").
 */
export function leerNumero(raw: string): number {
  let s = raw.trim().replace(/[$€\s]/g, "");
  if (s === "") return NaN;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, ""); // separador de miles
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(",", ".");             // coma decimal
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** Quita la marca de variable al final de un encabezado:
 *  "Gastos en publicidad, x" → "Gastos en publicidad", "Precio ($) (y)" → "Precio ($)". */
function limpiarEncabezado(celda: string): string {
  return celda.replace(/(?:[\s,;:]+|\s*\()\s*[xy]\s*\)?\s*$/i, "").trim();
}

/**
 * Busca un renglón de encabezados antes de los datos y devuelve los nombres
 * de las dos últimas columnas (x, y). Solo se usa con texto separado por
 * tabuladores, que es como lo copia Excel: con espacios no hay forma segura
 * de saber dónde termina un nombre y empieza el otro.
 */
export function leerEncabezados(texto: string): { x: string; y: string } | null {
  for (const linea of texto.split(/\r?\n/)) {
    if (!linea.trim()) continue;
    if (!linea.includes("\t")) return null;
    const celdas = linea.split("\t").map(c => c.trim());
    while (celdas.length && celdas[celdas.length - 1] === "") celdas.pop();
    if (celdas.length < 2) return null;
    const [x, y] = celdas.slice(-2);
    // El primer renglón con números ya es de datos: no había encabezado.
    if (Number.isFinite(leerNumero(x)) && Number.isFinite(leerNumero(y))) return null;
    const nx = limpiarEncabezado(x), ny = limpiarEncabezado(y);
    // Un encabezado que solo dice "x" o "y" no aporta un nombre.
    const util = (s: string) => s.length > 1;
    return util(nx) || util(ny) ? { x: util(nx) ? nx : "", y: util(ny) ? ny : "" } : null;
  }
  return null;
}

/**
 * Convierte texto pegado (filas de Excel) en pares. Cada renglón puede traer
 * 2 columnas (x, y) o 3 (etiqueta, x, y). Los renglones que no son datos
 * (como los encabezados) se ignoran.
 */
export function leerTablaPegada(texto: string): { etiqueta: string; x: string; y: string }[] {
  const filas: { etiqueta: string; x: string; y: string }[] = [];
  for (const linea of texto.split(/\r?\n/)) {
    if (!linea.trim()) continue;
    // Excel separa celdas con tabulador; si no hay, se aceptan ; o espacios.
    const celdas = (linea.includes("\t") ? linea.split("\t") : linea.split(/;|\s{2,}|\s(?=[-$\d])/))
      .map(c => c.trim())
      .filter(c => c !== "");
    if (celdas.length < 2) continue;
    const y = celdas[celdas.length - 1];
    const x = celdas[celdas.length - 2];
    if (!Number.isFinite(leerNumero(x)) || !Number.isFinite(leerNumero(y))) continue;
    const etiqueta = celdas.length >= 3 ? celdas.slice(0, -2).join(" ") : "";
    // Los renglones de resumen de la hoja ("Promedio / sumatoria", "Total"...)
    // traen números, pero no son observaciones: meterlos arruinaría la recta.
    if (/^(promedio|suma|sumatoria|total|media|Σ)/i.test(etiqueta)) continue;
    filas.push({ etiqueta, x: x.replace(/[$\s]/g, ""), y: y.replace(/[$\s]/g, "") });
  }
  return filas;
}
