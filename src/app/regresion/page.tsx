"use client";

import { useMemo, useState } from "react";
import { BlockMath, InlineMath } from "react-katex";
import { Plus, Trash2, RotateCcw, ClipboardPaste, Eraser, X } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input, Textarea } from "@/components/ui/Input";
import { Stat } from "@/components/ui/Stat";
import type { Data, Layout, PlotMouseEvent } from "plotly.js";
import PlotClient, { darkLayout } from "@/components/PlotClient";
import {
  calcularRegresion, predecir, tCriticoRegresion, fCriticoRegresion,
  describirCorrelacion, leerNumero, leerTablaPegada, leerEncabezados,
  diagnosticar, leerListaX,
} from "@/lib/regresion";
import { invNormal } from "@/lib/normal";
import { cn, fmt } from "@/lib/utils";

// ── Colores con significado ─────────────────────────────
// Se usan igual en tablas, gráficas y textos: así "cian" siempre quiere decir
// "lo que explica la recta" y "ámbar" siempre quiere decir "error".
const C_EXPLICADO = "#22d3ee";
const C_ERROR = "#f59e0b";
const C_SELECCION = "#7c5cff";
const C_PUNTO = "#ededf0";

interface FilaCampo {
  id: number;
  etiqueta: string;
  x: string;
  y: string;
}

/** Actividad de clase: capacidad para equipaje contra precio de botes inflables. */
const EJEMPLO_BOTES: FilaCampo[] = [
  ["S14", "4", "1595"], ["Orinoco", "4", "1399"], ["Outside Pro", "4", "1890"],
  ["Explorer 380X", "3", "795"], ["River XK2", "2.5", "600"], ["Sea Tiger", "4", "1995"],
  ["Maverik II", "3", "1205"], ["Starlite 100", "2", "583"], ["Fat Pack Cat", "3", "1048"],
].map(([etiqueta, x, y], i) => ({ id: i + 1, etiqueta, x, y }));

const NIVELES = [0.1, 0.05, 0.01];

/** Números de tabla: decimales fijos y separador de miles, para que las columnas se alineen. */
const fmtTabla = (n: number, d: number) =>
  Number.isFinite(n)
    ? n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })
    : "—";

/** Cuántos decimales lleva una columna según el tamaño de sus valores. */
const decimalesPara = (valores: number[]) => {
  const m = Math.max(0, ...valores.map(v => Math.abs(v)).filter(Number.isFinite));
  return m >= 100 ? 2 : 4;
};

/** Decimales con los que vienen capturados los datos (4.0 → 1, 1595 → 0), hasta 4. */
const decimalesOriginales = (valores: number[]) =>
  Math.min(4, Math.max(0, ...valores.map(v => {
    const t = String(v);
    return t.includes(".") ? t.split(".")[1].length : 0;
  })));

const fmtP = (p: number) => (!Number.isFinite(p) ? "—" : p < 0.0001 ? "< 0.0001" : fmt(p, 4));
const fmtInf = (x: number, d = 4) => (x === Infinity ? "∞" : x === -Infinity ? "−∞" : fmt(x, d));

/** Pone en minúscula la primera letra para usar un nombre a media oración
 *  ("Capacidad para equipaje" → "capacidad para equipaje"), salvo siglas como "PIB". */
const enOracion = (s: string) =>
  s.length > 1 && s[1] === s[1].toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(s[1])
    ? s
    : s.charAt(0).toLowerCase() + s.slice(1);

/** Ecuación ŷ = b₀ ± b₁x con el signo bien puesto. */
const ecuacion = (b0: number, b1: number, d: number) =>
  `ŷ = ${fmt(b0, d)} ${b1 < 0 ? "−" : "+"} ${fmt(Math.abs(b1), d)}x`;
const ecuacionTex = (b0: number, b1: number, d: number) =>
  `\\hat{y} = ${fmt(b0, d)} ${b1 < 0 ? "-" : "+"} ${fmt(Math.abs(b1), d)}\\,x`;

// ── Piezas de maquetación ───────────────────────────────

type CapituloId = "modelo" | "calculo" | "inferencia" | "supuestos";

const CAPITULOS: { id: CapituloId; n: string; t: string; corto: string; d: string }[] = [
  { id: "modelo", n: "I", t: "El modelo", corto: "Modelo", d: "Gráfica, ecuación, lectura y predicción" },
  { id: "calculo", n: "II", t: "El cálculo", corto: "Cálculo", d: "La tabla de clase y el desarrollo" },
  { id: "inferencia", n: "III", t: "La inferencia", corto: "Inferencia", d: "r², tabla ANOVA y coeficientes" },
  { id: "supuestos", n: "IV", t: "Supuestos", corto: "Supuestos", d: "Residuos y supuestos del error" },
];

// ── Supuestos del error y las gráficas que los revisan ──

type VistaId = "x-residuo" | "yhat-residuo" | "x-estandar" | "orden" | "normal-residuos" | "normal-excel";
type SupuestoId = "media" | "varianza" | "independencia" | "normalidad";

const VISTAS: Record<VistaId, { corto: string; titulo: string; como: string; alerta: string }> = {
  "x-residuo": {
    corto: "x contra y − ŷ",
    titulo: "x contra los residuos y − ŷ",
    como: "Si el modelo es adecuado, los puntos forman una banda horizontal pareja alrededor de 0, sin ninguna forma.",
    alerta: "Una curva (la relación no es lineal) o un embudo que se abre o se cierra (la varianza no es constante).",
  },
  "yhat-residuo": {
    corto: "ŷ contra y − ŷ",
    titulo: "ŷ contra los residuos y − ŷ",
    como: "Misma lectura: una banda horizontal pareja alrededor de 0. Con una sola x se ve igual que la gráfica contra x, solo reescalada; en regresión múltiple es la principal.",
    alerta: "Que la dispersión crezca o se cierre conforme crece ŷ (forma de embudo).",
  },
  "x-estandar": {
    corto: "x contra estandarizados",
    titulo: "x contra los residuales estandarizados",
    como: "Cada residuo dividido entre la desviación estándar de los residuos, igual que los «Residuos estándares» de Excel. Si el error es normal, cerca del 95 % queda entre −2 y 2.",
    alerta: "Puntos más allá de ±2 son posibles datos atípicos; si hay varios, el error no parece normal.",
  },
  "orden": {
    corto: "Orden de los datos",
    titulo: "Residuos en el orden de captura",
    como: "Los residuos en el orden en que se escribieron los datos. Deben saltar al azar arriba y abajo de 0.",
    alerta: "Rachas largas del mismo signo o una tendencia. Solo tiene sentido si el orden significa algo, como el tiempo.",
  },
  "normal-residuos": {
    corto: "Probabilidad normal",
    titulo: "Probabilidad normal de los residuos",
    como: "Cada residuo estandarizado contra el valor z que le tocaría si los errores fueran normales. Si el supuesto se cumple, los puntos quedan cerca de la diagonal.",
    alerta: "Puntos que se separan de la diagonal en forma de S o en los extremos.",
  },
  "normal-excel": {
    corto: "Como Excel",
    titulo: "Gráfico de probabilidad normal (Excel)",
    como: "Es el que genera Análisis de datos › Regresión: los valores de y ordenados contra su percentil. Si quedan casi en línea recta, y se parece a una normal.",
    alerta: "Excel grafica y, no los residuos: revisa la normalidad de y, no la del error. Úsalo para comparar con tu hoja, y la de residuos para concluir.",
  },
};

const SUPUESTOS: { id: SupuestoId; titulo: string; tex: string; idea: string; vistas: VistaId[] }[] = [
  { id: "media", titulo: "Media cero", tex: "E(\\varepsilon) = 0",
    idea: "En promedio el error no se inclina ni hacia arriba ni hacia abajo de la recta.",
    vistas: ["x-residuo", "yhat-residuo"] },
  { id: "varianza", titulo: "Varianza constante", tex: "\\operatorname{Var}(\\varepsilon) = \\sigma^2",
    idea: "La dispersión del error es la misma para cualquier valor de x.",
    vistas: ["yhat-residuo", "x-residuo"] },
  { id: "independencia", titulo: "Independencia", tex: "\\varepsilon_i \\text{ independientes}",
    idea: "El error de un dato no influye en el de ningún otro.",
    vistas: ["orden"] },
  { id: "normalidad", titulo: "Normalidad", tex: "\\varepsilon \\sim N(0,\\ \\sigma^2)",
    idea: "Los errores siguen una distribución normal.",
    vistas: ["x-estandar", "normal-residuos", "normal-excel"] },
];

function Capitulo({ id, children }: { id: CapituloId; children: React.ReactNode }) {
  return (
    <section id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`} className="space-y-6">
      {children}
    </section>
  );
}

/** Control segmentado pequeño para cambiar de vista dentro de una tarjeta. */
function Segmentos<T extends string>({ opciones, valor, onCambio, etiqueta }: {
  opciones: { id: T; t: string }[]; valor: T; onCambio: (v: T) => void; etiqueta: string;
}) {
  return (
    <div role="group" aria-label={etiqueta}
      className="inline-flex flex-wrap gap-1 p-1 rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--surface-2)]/45">
      {opciones.map(o => (
        <button
          key={o.id}
          onClick={() => onCambio(o.id)}
          aria-pressed={valor === o.id}
          className={cn(
            "px-2.5 py-1 rounded-[6px] text-[12px] transition-colors",
            valor === o.id ? "bg-white/[.07] text-white" : "text-[var(--muted)] hover:text-white",
          )}
        >
          {o.t}
        </button>
      ))}
    </div>
  );
}

function Encabezado({ eyebrow, titulo, nota }: { eyebrow: string; titulo: string; nota?: string }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h2 className="h-section mt-1.5">{titulo}</h2>
      </div>
      {nota && (
        <p className="hidden md:block max-w-sm text-[13px] text-[var(--muted)] text-right leading-relaxed">
          {nota}
        </p>
      )}
    </div>
  );
}

function Chip({ activo, onClick, color, children }: {
  activo: boolean; onClick: () => void; color: string; children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={activo}
      className={cn(
        "inline-flex items-center gap-2 px-2.5 py-1 rounded-full border text-[12px] transition-colors",
        activo
          ? "border-[var(--border-strong)] bg-white/[.05] text-white"
          : "border-[var(--border)] text-[var(--muted-2)] hover:text-[var(--muted)]",
      )}
    >
      <span
        className="h-2 w-2 rounded-full transition-opacity"
        style={{ background: color, opacity: activo ? 1 : 0.35 }}
      />
      {children}
    </button>
  );
}

const botonSecundario =
  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--surface-2)]/50 text-[12.5px] text-[var(--muted)] hover:text-white hover:border-[var(--border-strong)] transition-colors";
const botonPrimario =
  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--r-sm)] border border-[var(--accent)]/45 bg-[var(--accent)]/12 text-[12.5px] text-white hover:bg-[var(--accent)]/20 transition-colors";

export default function RegresionPage() {
  const [filas, setFilas] = useState<FilaCampo[]>(EJEMPLO_BOTES);
  const [nombreX, setNombreX] = useState("Capacidad para equipaje");
  const [nombreY, setNombreY] = useState("Precio");
  const [unidadX, setUnidadX] = useState("punto");
  const [unidadY, setUnidadY] = useState("dólares");
  const [alphaRaw, setAlphaRaw] = useState("0.05");
  const [x0Raw, setX0Raw] = useState("3");
  const [seleccion, setSeleccion] = useState<number | null>(null);
  const [verResiduos, setVerResiduos] = useState(false);
  const [verBandas, setVerBandas] = useState(false);
  const [pegando, setPegando] = useState(false);
  const [textoPegado, setTextoPegado] = useState("");
  const [capitulo, setCapitulo] = useState<CapituloId>("modelo");
  const [supuesto, setSupuesto] = useState<SupuestoId>("media");
  const [vista, setVista] = useState<VistaId>("x-residuo");

  const irA = (id: CapituloId) => {
    setCapitulo(id);
    // Si se cambia de pestaña desde abajo, se sube al inicio del capítulo.
    const barra = document.getElementById("pestanas");
    if (barra && barra.getBoundingClientRect().top < 0) barra.scrollIntoView({ block: "start" });
  };
  const elegirSupuesto = (id: SupuestoId) => {
    setSupuesto(id);
    setVista(SUPUESTOS.find(s => s.id === id)!.vistas[0]);
  };

  // ── Edición de datos ────────────────────────────────
  const siguienteId = useMemo(() => Math.max(0, ...filas.map(f => f.id)) + 1, [filas]);
  const agregarFila = () => setFilas(fs => [...fs, { id: siguienteId, etiqueta: "", x: "", y: "" }]);
  const quitarFila = (id: number) => {
    setFilas(fs => fs.filter(f => f.id !== id));
    if (seleccion === id) setSeleccion(null);
  };
  const editar = (id: number, cambios: Partial<FilaCampo>) =>
    setFilas(fs => fs.map(f => (f.id === id ? { ...f, ...cambios } : f)));
  const restaurar = () => {
    setFilas(EJEMPLO_BOTES);
    setNombreX("Capacidad para equipaje"); setNombreY("Precio");
    setUnidadX("punto"); setUnidadY("dólares");
    setX0Raw("3"); setSeleccion(null);
  };
  const limpiar = () => {
    setFilas([1, 2, 3].map(id => ({ id, etiqueta: "", x: "", y: "" })));
    setSeleccion(null);
  };
  const filasPegadas = useMemo(() => leerTablaPegada(textoPegado), [textoPegado]);
  const encabezados = useMemo(() => leerEncabezados(textoPegado), [textoPegado]);
  const aplicarPegado = () => {
    if (filasPegadas.length === 0) return;
    setFilas(filasPegadas.map((f, i) => ({
      id: i + 1,
      etiqueta: f.etiqueta,
      // Si el encabezado marca (y, x), se voltean para que x quede donde va.
      x: encabezados?.invertido ? f.y : f.x,
      y: encabezados?.invertido ? f.x : f.y,
    })));
    if (encabezados) {
      // Los encabezados indican que es otro problema: las unidades del anterior
      // ya no aplican, así que se vacían en lugar de dejar unas equivocadas.
      if (encabezados.x) { setNombreX(encabezados.x); setUnidadX(""); }
      if (encabezados.y) { setNombreY(encabezados.y); setUnidadY(""); }
    }
    setSeleccion(null); setPegando(false); setTextoPegado("");
  };

  // ── Cálculo ─────────────────────────────────────────
  const entradas = useMemo(
    () => filas.map((f, i) => ({
      id: f.id,
      etiqueta: f.etiqueta.trim() || `Dato ${i + 1}`,
      x: leerNumero(f.x),
      y: leerNumero(f.y),
    })),
    [filas],
  );
  const validas = useMemo(() => entradas.filter(e => Number.isFinite(e.x) && Number.isFinite(e.y)), [entradas]);
  const r = useMemo(() => calcularRegresion(validas), [validas]);

  const alpha = Number(alphaRaw);
  const alphaValido = alphaRaw.trim() !== "" && Number.isFinite(alpha) && alpha > 0 && alpha < 1;
  const alphaTxt = alphaValido ? fmt(alpha, 4) : "—";
  const confianzaPct = alphaValido ? fmt((1 - alpha) * 100, 2) : "—";

  const tCrit = r.ok && alphaValido ? tCriticoRegresion(r, alpha) : NaN;
  const fCrit = r.ok && alphaValido ? fCriticoRegresion(r, alpha) : NaN;
  const seRechaza = r.ok && alphaValido && (r.F === Infinity || (Number.isFinite(r.F) && r.F > fCrit));

  const x0s = leerListaX(x0Raw);
  const preds = r.ok ? x0s.map(x => predecir(r, x, tCrit)) : [];
  const pred = preds.length === 1 ? preds[0] : null;
  const diag = useMemo(() => (r.ok ? diagnosticar(r, invNormal) : null), [r]);

  const iSel = seleccion === null ? -1 : validas.findIndex(v => v.id === seleccion);
  const filaSel = iSel >= 0 && r.ok ? r.filas[iSel] : null;
  const alternar = (id: number) => setSeleccion(s => (s === id ? null : id));

  // Palabras del enunciado para redactar las conclusiones.
  const nx = enOracion(nombreX.trim() || "x");
  const ny = enOracion(nombreY.trim() || "y");
  const ux = unidadX.trim() || "unidad";
  const uy = unidadY.trim();
  const corr = describirCorrelacion(r.r);

  // ── Gráfica principal ───────────────────────────────
  // Cálculos baratos: el React Compiler ya los memoriza, no hace falta useMemo.
  const rangoX = ((): [number, number] => {
    if (!r.ok) return [0, 1];
    let lo = r.minX, hi = r.maxX;
    // Las predicciones se incluyen para que su marca no quede fuera de la gráfica.
    for (const x of x0s) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    const pad = (hi - lo) * 0.12 || 1;
    return [lo - pad, hi + pad];
  })();

  const bandas = (() => {
    if (!r.ok || !Number.isFinite(tCrit)) return null;
    const xs: number[] = [], cLo: number[] = [], cHi: number[] = [], pLo: number[] = [], pHi: number[] = [];
    for (let k = 0; k <= 80; k++) {
      const x = rangoX[0] + ((rangoX[1] - rangoX[0]) * k) / 80;
      const p = predecir(r, x, tCrit);
      xs.push(x); cLo.push(p.confianza[0]); cHi.push(p.confianza[1]);
      pLo.push(p.prediccion[0]); pHi.push(p.prediccion[1]);
    }
    return { xs, cLo, cHi, pLo, pHi };
  })();

  const trazas = (() => {
    if (!r.ok) return [];
    const t: Data[] = [];

    if (verBandas && bandas) {
      t.push(
        { x: bandas.xs, y: bandas.pLo, type: "scatter", mode: "lines", hoverinfo: "skip", showlegend: false,
          line: { color: "rgba(237,237,240,0.28)", width: 1, dash: "dot" } },
        { x: bandas.xs, y: bandas.pHi, type: "scatter", mode: "lines", hoverinfo: "skip",
          name: `Predicción ${confianzaPct}%`,
          line: { color: "rgba(237,237,240,0.28)", width: 1, dash: "dot" } },
        { x: bandas.xs, y: bandas.cLo, type: "scatter", mode: "lines", hoverinfo: "skip", showlegend: false,
          line: { color: "rgba(34,211,238,0)", width: 0 } },
        { x: bandas.xs, y: bandas.cHi, type: "scatter", mode: "lines", hoverinfo: "skip",
          name: `Confianza ${confianzaPct}%`, fill: "tonexty", fillcolor: "rgba(34,211,238,0.12)",
          line: { color: "rgba(34,211,238,0)", width: 0 } },
      );
    }

    // Como en Excel, la recta sólida va solo del x más chico al más grande: ahí
    // hay datos que la respaldan. Afuera se prolonga punteada para que se note
    // que esa parte ya es extrapolar.
    const recta = (x: number) => r.b0 + r.b1 * x;
    t.push({
      x: [rangoX[0], r.minX, null, r.maxX, rangoX[1]],
      y: [recta(rangoX[0]), recta(r.minX), null, recta(r.maxX), recta(rangoX[1])],
      type: "scatter", mode: "lines", hoverinfo: "skip", showlegend: false,
      line: { color: "rgba(34,211,238,0.45)", width: 1.5, dash: "dot" },
    });
    t.push({
      x: [r.minX, r.maxX], y: [recta(r.minX), recta(r.maxX)],
      type: "scatter", mode: "lines", name: "Recta ajustada", hoverinfo: "skip",
      line: { color: C_EXPLICADO, width: 2.5 },
    });

    if (verResiduos) {
      const xs: (number | null)[] = [], ys: (number | null)[] = [];
      r.filas.forEach(f => { xs.push(f.x, f.x, null); ys.push(f.y, f.yGorro, null); });
      t.push({
        x: xs, y: ys, type: "scatter", mode: "lines", name: "Residuos", hoverinfo: "skip",
        line: { color: C_ERROR, width: 1.5, dash: "dot" },
      });
    }

    // Descomposición del punto seleccionado: la firma de este módulo.
    if (filaSel) {
      const d = (rangoX[1] - rangoX[0]) * 0.012;
      t.push(
        { x: [filaSel.x - d, filaSel.x - d], y: [r.mediaY, filaSel.y], type: "scatter", mode: "lines",
          hoverinfo: "skip", showlegend: false, line: { color: "rgba(237,237,240,0.55)", width: 3 } },
        { x: [filaSel.x + d, filaSel.x + d], y: [r.mediaY, filaSel.yGorro], type: "scatter", mode: "lines",
          hoverinfo: "skip", showlegend: false, line: { color: C_EXPLICADO, width: 5 } },
        { x: [filaSel.x + d, filaSel.x + d], y: [filaSel.yGorro, filaSel.y], type: "scatter", mode: "lines",
          hoverinfo: "skip", showlegend: false, line: { color: C_ERROR, width: 3 } },
      );
    }

    t.push({
      x: r.filas.map(f => f.x), y: r.filas.map(f => f.y),
      customdata: validas.map(v => v.id),
      text: r.filas.map(f => f.etiqueta),
      type: "scatter", mode: "markers", name: "Datos",
      hovertemplate: "<b>%{text}</b><br>x = %{x}<br>y = %{y}<extra></extra>",
      marker: {
        size: validas.map(v => (v.id === seleccion ? 14 : 10)),
        color: validas.map(v => (v.id === seleccion ? C_SELECCION : C_PUNTO)),
        line: { color: "#0a0a0f", width: 1.5 },
      },
    });

    t.push({
      x: [r.mediaX], y: [r.mediaY], type: "scatter", mode: "markers", name: "(x̄, ȳ)",
      hovertemplate: "Centro de los datos (x̄, ȳ)<br>La recta siempre pasa por aquí<extra></extra>",
      marker: { symbol: "cross-thin", size: 14, color: "rgba(237,237,240,0.6)", line: { width: 1.5, color: "rgba(237,237,240,0.6)" } },
      showlegend: false,
    });

    if (preds.length > 0) {
      t.push({
        x: preds.map(p => p.x0), y: preds.map(p => p.yGorro), type: "scatter", mode: "markers",
        name: preds.length > 1 ? "Predicciones" : "Predicción",
        hovertemplate: `Predicción<br>x₀ = %{x}<br>ŷ = %{y:.2f}<extra></extra>`,
        marker: { symbol: "diamond", size: 12, color: "rgba(0,0,0,0)", line: { color: C_SELECCION, width: 2 } },
      });
    }
    return t;
  })();

  const alClicPunto = (ev: Readonly<PlotMouseEvent>) => {
    const id = ev.points?.[0]?.customdata;
    if (typeof id === "number") alternar(id);
  };

  // ── Tabla de cálculo (columnas como en la hoja de clase) ──
  const columnas = r.ok ? [
    { grupo: "Datos", math: "xᵢ", clase: nombreX || "x", v: r.filas.map(f => f.x), pie: { k: "x̄", v: r.mediaX }, original: true },
    { grupo: "Datos", math: "yᵢ", clase: nombreY || "y", v: r.filas.map(f => f.y), pie: { k: "ȳ", v: r.mediaY }, original: true },
    { grupo: "Desviaciones", math: "xᵢ − x̄", clase: "Xi − prom x", v: r.filas.map(f => f.dx) },
    { grupo: "Desviaciones", math: "yᵢ − ȳ", clase: "Yi − prom y", v: r.filas.map(f => f.dy) },
    { grupo: "Desviaciones", math: "(xᵢ − x̄)\n(yᵢ − ȳ)", clase: "multiplicación", v: r.filas.map(f => f.producto), pie: { k: "Σ", v: r.Sxy } },
    { grupo: "Desviaciones", math: "(xᵢ − x̄)²", clase: "(Xi − prom x)^2", v: r.filas.map(f => f.dx2), pie: { k: "Σ", v: r.Sxx } },
    { grupo: "Recta", math: "ŷᵢ", clase: "ŷ", v: r.filas.map(f => f.yGorro), tono: C_EXPLICADO },
    { grupo: "Recta", math: "(ŷᵢ − ȳ)²", clase: "(ŷ − prom y)^2", v: r.filas.map(f => f.explicado2), pie: { k: "SCR", v: r.SCR }, tono: C_EXPLICADO },
    { grupo: "Recta", math: "(yᵢ − ȳ)²", clase: "(Yi − prom y)^2", v: r.filas.map(f => f.total2), pie: { k: "STC", v: r.STC } },
    { grupo: "Residuos", math: "yᵢ − ŷᵢ", clase: "residuo", v: r.filas.map(f => f.residuo), tono: C_ERROR },
    { grupo: "Residuos", math: "(yᵢ − ŷᵢ)²", clase: "(y − ŷ)^2", v: r.filas.map(f => f.residuo2), pie: { k: "SCE", v: r.SCE }, tono: C_ERROR },
  ].map(c => ({
    ...c,
    d: "original" in c ? decimalesOriginales(c.v) : decimalesPara(c.v),
    // El pie (promedios y sumas) siempre lleva decimales, aunque los datos sean enteros.
    dPie: decimalesPara(c.v),
  })) : [];

  const grupos = columnas.reduce<{ nombre: string; span: number }[]>((acc, c) => {
    const ultimo = acc[acc.length - 1];
    if (ultimo && ultimo.nombre === c.grupo) ultimo.span++;
    else acc.push({ nombre: c.grupo, span: 1 });
    return acc;
  }, []);

  const pctExplicado = r.ok && Number.isFinite(r.r2) ? r.r2 * 100 : NaN;

  // ── Gráfica del visor de supuestos ──────────────────
  const graficaVista = ((): { data: Data[]; layout: Partial<Layout>; dato?: string } => {
    const vacio = { data: [], layout: { ...darkLayout } };
    if (!r.ok || !diag) return vacio;

    const ids = validas.map(v => v.id);
    const marcador = (color: string) => ({
      size: ids.map(id => (id === seleccion ? 13 : 9)),
      color: ids.map(id => (id === seleccion ? C_SELECCION : color)),
      line: { color: "#0a0a0f", width: 1.5 },
    });
    const base = {
      ...darkLayout, height: 320, autosize: true, showlegend: false,
      margin: { l: 60, r: 16, t: 10, b: 46 },
    };
    const lineaCero = {
      type: "line" as const, xref: "paper" as const, x0: 0, x1: 1, y0: 0, y1: 0,
      line: { color: C_EXPLICADO, width: 1.5 },
    };
    const sumaE = r.filas.reduce((s, f) => s + f.residuo, 0);
    const datoSuma = `Σ(yᵢ − ŷᵢ) = ${fmt(Math.abs(sumaE) < 1e-9 ? 0 : sumaE, 4)}: con mínimos cuadrados los residuos siempre suman cero.`;

    switch (vista) {
      case "x-residuo":
        return {
          data: [{
            x: r.filas.map(f => f.x), y: r.filas.map(f => f.residuo),
            customdata: ids, text: r.filas.map(f => f.etiqueta), type: "scatter", mode: "markers",
            hovertemplate: "<b>%{text}</b><br>x = %{x}<br>y − ŷ = %{y:.4f}<extra></extra>",
            marker: marcador(C_ERROR),
          }],
          layout: {
            ...base, shapes: [lineaCero],
            xaxis: { ...darkLayout.xaxis, title: { text: nombreX || "x" }, zeroline: false },
            yaxis: { ...darkLayout.yaxis, title: { text: "Residuo y − ŷ" }, zeroline: false },
          },
          dato: datoSuma,
        };
      case "yhat-residuo":
        return {
          data: [{
            x: r.filas.map(f => f.yGorro), y: r.filas.map(f => f.residuo),
            customdata: ids, text: r.filas.map(f => f.etiqueta), type: "scatter", mode: "markers",
            hovertemplate: "<b>%{text}</b><br>ŷ = %{x:.4f}<br>y − ŷ = %{y:.4f}<extra></extra>",
            marker: marcador(C_ERROR),
          }],
          layout: {
            ...base, shapes: [lineaCero],
            xaxis: { ...darkLayout.xaxis, title: { text: "ŷ (valor estimado)" }, zeroline: false },
            yaxis: { ...darkLayout.yaxis, title: { text: "Residuo y − ŷ" }, zeroline: false },
          },
          dato: datoSuma,
        };
      case "x-estandar": {
        const e = diag.estandarizados;
        const lim = Math.max(2.6, ...e.map(v => Math.abs(v) + 0.3));
        const banda = (y: number) => ({
          type: "line" as const, xref: "paper" as const, x0: 0, x1: 1, y0: y, y1: y,
          line: { color: "rgba(237,237,240,0.35)", width: 1, dash: "dash" as const },
        });
        return {
          data: [{
            x: r.filas.map(f => f.x), y: e,
            customdata: ids, text: r.filas.map(f => f.etiqueta), type: "scatter", mode: "markers",
            hovertemplate: "<b>%{text}</b><br>x = %{x}<br>Residuo estándar = %{y:.4f}<extra></extra>",
            marker: marcador(C_ERROR),
          }],
          layout: {
            ...base, shapes: [lineaCero, banda(2), banda(-2)],
            xaxis: { ...darkLayout.xaxis, title: { text: nombreX || "x" }, zeroline: false },
            yaxis: { ...darkLayout.yaxis, title: { text: "Residual estandarizado" }, zeroline: false, range: [-lim, lim] },
          },
          dato: `${diag.dentroDe2} de ${r.n} residuos (${fmt((100 * diag.dentroDe2) / r.n, 1)}%) quedan entre −2 y 2 · s = √(SCE/(n − 1)) = ${fmt(diag.desvResiduos, 4)}`,
        };
      }
      case "orden": {
        let cambios = 0;
        for (let i = 1; i < r.filas.length; i++) {
          if (Math.sign(r.filas[i].residuo) !== Math.sign(r.filas[i - 1].residuo)) cambios++;
        }
        return {
          data: [{
            x: r.filas.map((_, i) => i + 1), y: r.filas.map(f => f.residuo),
            customdata: ids, text: r.filas.map(f => f.etiqueta), type: "scatter", mode: "lines+markers",
            hovertemplate: "<b>%{text}</b><br>Dato %{x}<br>y − ŷ = %{y:.4f}<extra></extra>",
            line: { color: "rgba(245,158,11,0.35)", width: 1 },
            marker: marcador(C_ERROR),
          }],
          layout: {
            ...base, shapes: [lineaCero],
            xaxis: { ...darkLayout.xaxis, title: { text: "Orden del dato" }, zeroline: false, dtick: r.n > 20 ? undefined : 1 },
            yaxis: { ...darkLayout.yaxis, title: { text: "Residuo y − ŷ" }, zeroline: false },
          },
          dato: `El signo del residuo cambia ${cambios} de ${r.n - 1} veces posibles entre datos consecutivos.`,
        };
      }
      case "normal-residuos": {
        const pts = diag.normal;
        const lo = Math.min(...pts.map(p => Math.min(p.z, p.residuo))) - 0.2;
        const hi = Math.max(...pts.map(p => Math.max(p.z, p.residuo))) + 0.2;
        return {
          data: [
            {
              x: [lo, hi], y: [lo, hi], type: "scatter", mode: "lines", hoverinfo: "skip",
              line: { color: C_EXPLICADO, width: 1.5 },
            },
            {
              x: pts.map(p => p.z), y: pts.map(p => p.residuo),
              customdata: pts.map(p => ids[p.indice]), text: pts.map(p => r.filas[p.indice].etiqueta),
              type: "scatter", mode: "markers",
              hovertemplate: "<b>%{text}</b><br>z = %{x:.4f}<br>Residuo estándar = %{y:.4f}<extra></extra>",
              marker: {
                size: pts.map(p => (ids[p.indice] === seleccion ? 13 : 9)),
                color: pts.map(p => (ids[p.indice] === seleccion ? C_SELECCION : C_ERROR)),
                line: { color: "#0a0a0f", width: 1.5 },
              },
            },
          ],
          layout: {
            ...base,
            xaxis: { ...darkLayout.xaxis, title: { text: "Puntuación normal z" }, zeroline: false },
            yaxis: { ...darkLayout.yaxis, title: { text: "Residual estandarizado" }, zeroline: false },
          },
          dato: "Cada z sale de la normal estándar: z = Φ⁻¹((i − 0.5)/n), con los residuos ordenados de menor a mayor.",
        };
      }
      case "normal-excel":
        return {
          data: [{
            x: diag.excel.map(p => p.percentil), y: diag.excel.map(p => p.y),
            type: "scatter", mode: "markers",
            hovertemplate: "Percentil %{x:.2f}<br>y = %{y}<extra></extra>",
            marker: { size: 9, color: C_PUNTO, line: { color: "#0a0a0f", width: 1.5 } },
          }],
          layout: {
            ...base,
            xaxis: { ...darkLayout.xaxis, title: { text: "Percentil de la muestra" }, zeroline: false, range: [0, 100] },
            yaxis: { ...darkLayout.yaxis, title: { text: nombreY || "y" }, zeroline: false },
          },
          dato: `Percentiles: 100(i − 0.5)/n → ${diag.excel.slice(0, 3).map(p => fmt(p.percentil, 2)).join(", ")}${r.n > 3 ? ", …" : ""}`,
        };
    }
  })();

  return (
    <div className="space-y-12">
      <header className="flex flex-col gap-3 max-w-2xl">
        <span className="eyebrow eyebrow--accent">06 · Regresión lineal simple</span>
        <h1 className="h-page">Regresión lineal simple</h1>
        <p className="text-[14.5px] text-[var(--muted)] leading-relaxed">
          Busca la recta que mejor describe cómo cambia una variable{" "}
          <span className="text-white">y</span> cuando cambia otra{" "}
          <span className="text-white">x</span>. «Mejor» tiene un sentido preciso: es la recta que
          hace más pequeña la suma de los errores al cuadrado. De ahí el nombre de{" "}
          <span className="text-white">mínimos cuadrados</span>.
        </p>
      </header>

      {/* ── Datos ───────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <span className="eyebrow">Datos</span>
            <h2 className="h-section mt-1.5">Planteamiento del problema</h2>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={restaurar} className={botonSecundario}>
              <RotateCcw className="h-[13px] w-[13px]" /> Ejemplo de clase
            </button>
            <button onClick={limpiar} className={botonSecundario}>
              <Eraser className="h-[13px] w-[13px]" /> Limpiar
            </button>
            <button onClick={() => setPegando(p => !p)} className={pegando ? botonPrimario : botonSecundario}>
              <ClipboardPaste className="h-[13px] w-[13px]" /> Pegar desde Excel
            </button>
          </div>
        </div>

        {pegando && (
          <Card pad="sm" tone="quiet" className="space-y-3">
            <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
              Selecciona en Excel las columnas <span className="text-white">(etiqueta,) x, y</span>,
              cópialas y pégalas aquí. Si incluyes los encabezados, se usan como nombres de las
              variables. Se aceptan formatos como <span className="num text-white">$1,595</span>.
            </p>
            <Textarea
              rows={5}
              value={textoPegado}
              onChange={e => setTextoPegado(e.target.value)}
              placeholder={"S14\t4\t1595\nOrinoco\t4\t1399\n…"}
              className="text-[12.5px]"
            />
            <div className="flex items-center justify-between gap-3">
              <div className="text-[12px] text-[var(--muted-2)] space-y-0.5 min-w-0">
                <div className="num">{textoPegado.trim() ? `${filasPegadas.length} pares reconocidos` : ""}</div>
                {encabezados && (
                  <div className="truncate">
                    Variables:{" "}
                    {encabezados.x && <><span className="num text-white">x</span> = <span className="text-white">{encabezados.x}</span></>}
                    {encabezados.x && encabezados.y && " · "}
                    {encabezados.y && <><span className="num text-white">y</span> = <span className="text-white">{encabezados.y}</span></>}
                  </div>
                )}
                {encabezados?.invertido && (
                  <div className="text-[#fcd34d]">
                    Las columnas venían como (y, x): se acomodan solas al cargar.
                  </div>
                )}
              </div>
              <button
                onClick={aplicarPegado}
                disabled={filasPegadas.length === 0}
                className={cn(botonPrimario, "disabled:opacity-40 disabled:cursor-not-allowed")}
              >
                Reemplazar datos
              </button>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
          {/* Tabla editable */}
          <Card pad="sm" className="lg:col-span-3">
            <div className="max-h-[430px] overflow-y-auto -mx-1 px-1">
              <table className="w-full text-[13px] border-collapse">
                <thead className="sticky top-0 bg-[var(--surface)] z-10">
                  <tr className="text-left">
                    <th className="label font-medium pb-2 pr-2 w-7">#</th>
                    <th className="label font-medium pb-2 pr-2">Etiqueta</th>
                    <th className="label font-medium pb-2 pr-2 w-[24%]">
                      <span className="text-white">x</span> · <span className="normal-case">{nombreX || "independiente"}</span>
                    </th>
                    <th className="label font-medium pb-2 pr-2 w-[24%]">
                      <span className="text-white">y</span> · <span className="normal-case">{nombreY || "dependiente"}</span>
                    </th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f, i) => {
                    const xMal = f.x.trim() !== "" && !Number.isFinite(leerNumero(f.x));
                    const yMal = f.y.trim() !== "" && !Number.isFinite(leerNumero(f.y));
                    return (
                      <tr key={f.id} className={cn(seleccion === f.id && "bg-[var(--accent)]/[.07]")}>
                        <td className="num text-[11.5px] text-[var(--muted-2)] py-1 pr-2">{i + 1}</td>
                        <td className="py-1 pr-2">
                          <Input value={f.etiqueta} onChange={e => editar(f.id, { etiqueta: e.target.value })}
                            placeholder={`Dato ${i + 1}`} aria-label={`Etiqueta del dato ${i + 1}`}
                            className="h-8 text-[12.5px] font-sans" />
                        </td>
                        <td className="py-1 pr-2">
                          <Input value={f.x} onChange={e => editar(f.id, { x: e.target.value })} inputMode="decimal"
                            aria-label={`x del dato ${i + 1}`} aria-invalid={xMal}
                            className={cn("h-8 text-[12.5px]", xMal && "border-[#ef4444]/60")} />
                        </td>
                        <td className="py-1 pr-2">
                          <Input value={f.y} onChange={e => editar(f.id, { y: e.target.value })} inputMode="decimal"
                            aria-label={`y del dato ${i + 1}`} aria-invalid={yMal}
                            className={cn("h-8 text-[12.5px]", yMal && "border-[#ef4444]/60")} />
                        </td>
                        <td className="py-1">
                          <button
                            onClick={() => quitarFila(f.id)}
                            disabled={filas.length <= 1}
                            aria-label={`Quitar el dato ${i + 1}`}
                            className="h-8 w-8 grid place-items-center rounded-[var(--r-sm)] text-[var(--muted-2)] hover:text-[#ef4444] hover:bg-white/[.04] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="h-[14px] w-[14px]" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-3 pt-3 border-t border-[var(--border)] flex items-center justify-between gap-3">
              <span className="text-[12px] text-[var(--muted-2)] num">
                n = {validas.length} pares válidos
                {validas.length < filas.length && ` · ${filas.length - validas.length} incompletos se ignoran`}
              </span>
              <button onClick={agregarFila} className={botonPrimario}>
                <Plus className="h-[13px] w-[13px]" /> Agregar dato
              </button>
            </div>
          </Card>

          {/* Variables y α */}
          <Card pad="sm" tone="quiet" className="lg:col-span-2 space-y-4">
            <div>
              <div className="label mb-1">¿Cómo se llaman las variables?</div>
              <p className="text-[12px] text-[var(--muted-2)] leading-snug">
                Se usan en los ejes y para redactar las conclusiones con las palabras del enunciado.
              </p>
            </div>
            <div className="space-y-2.5">
              <div className="text-[12px] text-[var(--muted)]">
                <span className="num text-white">x</span> · independiente (la que explica)
              </div>
              <div className="grid grid-cols-[1fr_38%] gap-2">
                <Input value={nombreX} onChange={e => setNombreX(e.target.value)} placeholder="Capacidad para equipaje"
                  aria-label="Nombre de la variable x" className="text-[13px] font-sans" />
                <Input value={unidadX} onChange={e => setUnidadX(e.target.value)} placeholder="punto"
                  aria-label="Unidad de x en singular" className="text-[13px] font-sans" />
              </div>
              <div className="text-[12px] text-[var(--muted)] pt-1">
                <span className="num text-white">y</span> · dependiente (la que se predice)
              </div>
              <div className="grid grid-cols-[1fr_38%] gap-2">
                <Input value={nombreY} onChange={e => setNombreY(e.target.value)} placeholder="Precio"
                  aria-label="Nombre de la variable y" className="text-[13px] font-sans" />
                <Input value={unidadY} onChange={e => setUnidadY(e.target.value)} placeholder="dólares"
                  aria-label="Unidad de y en plural" className="text-[13px] font-sans" />
              </div>
              <p className="text-[11.5px] text-[var(--muted-2)]">
                La unidad de x va en singular (punto, año, hora) y la de y en plural (dólares, kilos).
              </p>
            </div>

            <div className="pt-3.5 border-t border-[var(--border)]">
              <div className="label mb-2">Nivel de significancia α</div>
              <div className="flex gap-1.5">
                <Input
                  type="number" step="0.001" min="0" max="1"
                  value={alphaRaw}
                  onChange={e => setAlphaRaw(e.target.value)}
                  aria-label="Nivel de significancia"
                  className={cn("w-[38%]", !alphaValido && "border-[#ef4444]/60")}
                />
                {NIVELES.map(a => (
                  <button
                    key={a}
                    onClick={() => setAlphaRaw(String(a))}
                    className={cn(
                      "num flex-1 rounded-[var(--r-sm)] border text-[12.5px] transition-colors",
                      alpha === a
                        ? "bg-[var(--accent)]/12 border-[var(--accent)]/45 text-white"
                        : "bg-[var(--surface-2)]/50 border-[var(--border)] text-[var(--muted)] hover:text-white hover:border-[var(--border-strong)]",
                    )}
                  >
                    {fmt(a, 2)}
                  </button>
                ))}
              </div>
              <p className={cn("mt-1.5 text-[12px]", alphaValido ? "text-[var(--muted-2)]" : "text-[#ef4444]")}>
                {alphaValido
                  ? <>Confianza del <span className="num">{confianzaPct}%</span> para intervalos y pruebas.</>
                  : "α debe ser un número entre 0 y 1 (por ejemplo 0.04)."}
              </p>
            </div>
          </Card>
        </div>
      </section>

      {!r.ok && (
        <Card pad="lg" tone="quiet">
          <p className="text-[13.5px] text-[var(--muted)]">{r.error}</p>
        </Card>
      )}

      {r.ok && (
        <>
          {/* ── Pestañas de capítulos ──────────────────── */}
          <div id="pestanas" className="sticky top-0 z-30 -mx-3 px-3 py-2.5 bg-[var(--background)]/85 backdrop-blur-md border-b border-[var(--border)]">
            <div
              role="tablist"
              aria-label="Capítulos del módulo"
              className="grid grid-cols-4 gap-2"
              onKeyDown={e => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                const i = CAPITULOS.findIndex(c => c.id === capitulo);
                const sig = CAPITULOS[(i + (e.key === "ArrowRight" ? 1 : CAPITULOS.length - 1)) % CAPITULOS.length].id;
                irA(sig);
                document.getElementById(`tab-${sig}`)?.focus();
              }}
            >
              {CAPITULOS.map(c => {
                const activo = c.id === capitulo;
                return (
                  <button
                    key={c.id}
                    id={`tab-${c.id}`}
                    role="tab"
                    aria-selected={activo}
                    aria-controls={`panel-${c.id}`}
                    tabIndex={activo ? 0 : -1}
                    onClick={() => irA(c.id)}
                    className={cn(
                      "group flex items-start justify-center sm:justify-start gap-2.5 rounded-[var(--r-md)] border px-1.5 py-2 sm:px-4 sm:py-3 text-center sm:text-left transition-colors min-w-0",
                      activo
                        ? "border-[var(--accent)]/45 bg-[var(--accent)]/[.08]"
                        : "border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-white/[.015]",
                    )}
                  >
                    <span className={cn(
                      "hidden sm:inline num text-[12.5px] pt-px w-5 shrink-0 transition-colors",
                      activo ? "text-[var(--accent)]" : "text-[var(--muted-2)] group-hover:text-[var(--muted)]",
                    )}>
                      {c.n}
                    </span>
                    <span className="flex flex-col gap-0.5 min-w-0">
                      <span className={cn(
                        "text-[11.5px] sm:text-[13.5px] font-medium truncate transition-colors",
                        activo ? "text-white" : "text-[var(--muted)] group-hover:text-white",
                      )}>
                        <span className="sm:hidden">{c.corto}</span>
                        <span className="hidden sm:inline">{c.t}</span>
                      </span>
                      <span className="hidden md:block text-[11.5px] text-[var(--muted-2)] leading-snug">{c.d}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ════════════ I · EL MODELO ════════════ */}
          {capitulo === "modelo" && (
          <Capitulo id="modelo">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
              <Card pad="md" className="lg:col-span-2">
                <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
                  <div>
                    <CardTitle>Diagrama de dispersión</CardTitle>
                    <p className="text-[12.5px] text-[var(--muted)] mt-1">
                      Toca un punto para ver cómo se reparte su distancia al promedio.
                    </p>
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    <Chip activo={verResiduos} onClick={() => setVerResiduos(v => !v)} color={C_ERROR}>
                      Residuos
                    </Chip>
                    <Chip activo={verBandas} onClick={() => setVerBandas(v => !v)} color={C_EXPLICADO}>
                      Bandas {alphaValido ? `${confianzaPct}%` : ""}
                    </Chip>
                  </div>
                </div>
                <PlotClient
                  data={trazas}
                  onClick={alClicPunto}
                  layout={{
                    ...darkLayout, height: 400, autosize: true,
                    margin: { l: 60, r: 16, t: 10, b: 46 },
                    showlegend: true,
                    legend: { orientation: "h", x: 0, y: -0.16, font: { size: 11, color: "#8a8a98" } },
                    hovermode: "closest",
                    xaxis: { ...darkLayout.xaxis, title: { text: nombreX || "x" }, range: rangoX, zeroline: false },
                    yaxis: { ...darkLayout.yaxis, title: { text: nombreY || "y" }, zeroline: false },
                    shapes: filaSel ? [{
                      type: "line", xref: "paper", x0: 0, x1: 1, y0: r.mediaY, y1: r.mediaY,
                      line: { color: "rgba(237,237,240,0.35)", width: 1, dash: "dot" },
                    }] : [],
                    annotations: filaSel ? [{
                      xref: "paper", x: 0, y: r.mediaY, xanchor: "left", yshift: 9, showarrow: false,
                      text: `ȳ = ${fmt(r.mediaY, 2)}`, font: { size: 11, color: "rgba(237,237,240,0.6)" },
                    }] : [],
                  }}
                  config={{ displayModeBar: false, responsive: true }}
                  useResizeHandler
                  style={{ width: "100%" }}
                />
              </Card>

              {/* Panel lateral: ecuación + punto seleccionado */}
              <div className="flex flex-col gap-5">
                <Card tone="elevated" pad="md">
                  <div className="label">Ecuación de regresión estimada</div>
                  <div className="num text-white font-semibold text-[22px] leading-tight mt-2.5 break-words">
                    {ecuacion(r.b0, r.b1, 2)}
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Stat label="r" value={fmt(r.r, 4)} size="sm" />
                    <Stat label="r²" value={fmt(r.r2, 4)} size="sm" accent />
                  </div>
                  <p className="text-[12.5px] text-[var(--muted)] mt-3 leading-relaxed">
                    Relación lineal <span className="text-white">{corr.sentido} {corr.fuerza}</span>.
                  </p>
                </Card>

                <Card pad="md" className="flex-1">
                  {filaSel ? (
                    <div className="space-y-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="label">Punto seleccionado</div>
                          <div className="text-[15px] font-semibold text-white mt-1">{filaSel.etiqueta}</div>
                          <div className="num text-[12px] text-[var(--muted)] mt-0.5">
                            x = {fmt(filaSel.x)} · y = {fmt(filaSel.y)} · ŷ = {fmt(filaSel.yGorro, 2)}
                          </div>
                        </div>
                        <button onClick={() => setSeleccion(null)} aria-label="Quitar selección"
                          className="h-7 w-7 grid place-items-center rounded-[6px] text-[var(--muted-2)] hover:text-white hover:bg-white/[.04]">
                          <X className="h-[14px] w-[14px]" />
                        </button>
                      </div>
                      <div className="space-y-2 text-[12.5px]">
                        {[
                          { c: "rgba(237,237,240,0.55)", t: "Total", f: "y − ȳ", v: filaSel.dy },
                          { c: C_EXPLICADO, t: "Explicado por la recta", f: "ŷ − ȳ", v: filaSel.yGorro - r.mediaY },
                          { c: C_ERROR, t: "Error (residuo)", f: "y − ŷ", v: filaSel.residuo },
                        ].map(p => (
                          <div key={p.t} className="flex items-center gap-2.5">
                            <span className="h-3.5 w-[3px] rounded-full shrink-0" style={{ background: p.c }} />
                            <span className="text-[var(--muted)] flex-1">
                              {p.t} <span className="num text-[var(--muted-2)]">{p.f}</span>
                            </span>
                            <span className="num text-white">{fmt(p.v, 2)}</span>
                          </div>
                        ))}
                      </div>
                      <p className="num text-[12px] text-white border-t border-[var(--border)] pt-3 break-words">
                        {fmt(filaSel.dy, 2)} = {fmt(filaSel.yGorro - r.mediaY, 2)} + ({fmt(filaSel.residuo, 2)})
                      </p>
                      <p className="text-[12px] text-[var(--muted)] leading-relaxed">
                        Elevando al cuadrado y sumando sobre todos los puntos, esto se convierte en{" "}
                        <span className="text-white">STC = SCR + SCE</span>.
                      </p>
                    </div>
                  ) : (
                    <div className="h-full flex flex-col justify-center gap-2.5">
                      <div className="label">Descomposición de un punto</div>
                      <BlockMath math={`\\underbrace{y_i-\\bar{y}}_{\\text{total}} = \\underbrace{\\color{#22d3ee}{\\hat{y}_i-\\bar{y}}}_{\\text{explicado}} + \\underbrace{\\color{#f59e0b}{y_i-\\hat{y}_i}}_{\\text{error}}`} />
                      <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
                        Elige un punto en la gráfica o una fila de la tabla de cálculo para ver estas
                        tres distancias dibujadas.
                      </p>
                    </div>
                  )}
                </Card>
              </div>
            </div>

            {/* Lectura + predicción */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
              <Card pad="md" className="lg:col-span-3">
                <CardHeader>
                  <CardTitle>Lectura del modelo</CardTitle>
                  <CardDescription>Las respuestas que suele pedir el enunciado, redactadas con tus datos.</CardDescription>
                </CardHeader>
                <ol className="space-y-4 text-[13.5px] leading-relaxed">
                  <li className="flex gap-3">
                    <span className="step-num shrink-0">1</span>
                    <div>
                      <div className="label mb-1">¿Qué indica el diagrama?</div>
                      <p className="text-white">
                        {corr.sentido === "nula" || !Number.isFinite(r.r) ? (
                          <>No se aprecia una relación lineal entre {nx} y {ny}.</>
                        ) : (
                          <>
                            Una relación lineal <span className="font-semibold">{corr.sentido} {corr.fuerza}</span>{" "}
                            (r = {fmt(r.r, 4)}): a mayor {nx}, {corr.sentido === "positiva" ? "mayor" : "menor"} {ny}.
                          </>
                        )}
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="step-num shrink-0">2</span>
                    <div>
                      <div className="label mb-1">Interpretación de la pendiente b₁ = {fmt(r.b1, 4)}</div>
                      <p className="text-white">
                        Por cada {ux} adicional de {nx}, el valor estimado de {ny}{" "}
                        {r.b1 >= 0 ? "aumenta" : "disminuye"} en{" "}
                        <span className="font-semibold num">{fmt(Math.abs(r.b1), 2)}{uy ? ` ${uy}` : ""}</span>.
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="step-num shrink-0">3</span>
                    <div>
                      <div className="label mb-1">Interpretación de la ordenada b₀ = {fmt(r.b0, 4)}</div>
                      <p className="text-white">
                        Es el valor estimado de {ny} cuando {nx} vale 0.
                        {(r.minX > 0 || r.maxX < 0) && (
                          <span className="text-[var(--muted)]">
                            {" "}Como x = 0 queda fuera de los datos observados ({fmt(r.minX)} a {fmt(r.maxX)}),
                            aquí b₀ no tiene una interpretación práctica: solo fija la altura de la recta.
                          </span>
                        )}
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="step-num shrink-0">4</span>
                    <div>
                      <div className="label mb-1">Bondad del ajuste</div>
                      <p className="text-white">
                        El <span className="num font-semibold">{fmt(pctExplicado, 2)}%</span> de la variación de {ny} se
                        explica por su relación lineal con {nx} (r² = {fmt(r.r2, 4)}).
                      </p>
                    </div>
                  </li>
                </ol>
              </Card>

              <Card tone="elevated" pad="md" className="lg:col-span-2">
                <div className="label mb-2">Predicción</div>
                <div className="flex items-center gap-2">
                  <span className="num text-[13px] text-[var(--muted)] shrink-0">x₀ =</span>
                  <Input value={x0Raw} onChange={e => setX0Raw(e.target.value)} inputMode="decimal"
                    aria-label="Valores de x para predecir"
                    className={cn(x0Raw.trim() !== "" && x0s.length === 0 && "border-[#ef4444]/60")} />
                </div>
                <p className="mt-1.5 text-[11.5px] text-[var(--muted-2)]">
                  Para varios valores a la vez, sepáralos con comas: 1.5, 2
                </p>

                {preds.length > 1 ? (
                  <>
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-[12.5px] border-collapse whitespace-nowrap">
                        <thead>
                          <tr className="text-left">
                            <th className="label font-medium pb-2 pr-3">x₀</th>
                            <th className="label font-medium pb-2 pr-3 text-right">ŷ</th>
                            <th className="label font-medium pb-2 pr-3 text-right">Confianza {confianzaPct}%</th>
                            <th className="label font-medium pb-2 text-right">Predicción {confianzaPct}%</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preds.map((p, i) => (
                            <tr key={i} className="border-t border-[var(--border)]">
                              <td className="num py-2 pr-3 text-white">
                                {fmt(p.x0)}
                                {p.extrapola && <span className="ml-1.5 text-[#fcd34d]" title="Fuera del rango observado: es extrapolar">*</span>}
                              </td>
                              <td className="num py-2 pr-3 text-right text-white font-semibold">{fmt(p.yGorro, 2)}</td>
                              <td className="num py-2 pr-3 text-right text-[var(--muted)]">[{fmt(p.confianza[0], 2)}, {fmt(p.confianza[1], 2)}]</td>
                              <td className="num py-2 text-right text-[var(--muted)]">[{fmt(p.prediccion[0], 2)}, {fmt(p.prediccion[1], 2)}]</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <ul className="mt-3 space-y-1 text-[12.5px] text-white leading-relaxed">
                      {preds.map((p, i) => (
                        <li key={i}>
                          Con {nx} = {fmt(p.x0)}, el valor estimado de {ny} es{" "}
                          <span className="num font-semibold">{fmt(p.yGorro, 2)}{uy ? ` ${uy}` : ""}</span>.
                        </li>
                      ))}
                    </ul>
                    {preds.some(p => p.extrapola) && (
                      <p className="mt-3 text-[12px] text-[#fcd34d] leading-relaxed">
                        * Fuera del rango observado ({fmt(r.minX)} a {fmt(r.maxX)}): es extrapolar.
                      </p>
                    )}
                    <p className="mt-3 pt-3 border-t border-[var(--border)] text-[11.5px] text-[var(--muted-2)] leading-relaxed">
                      Confianza: para el <em>promedio</em> de {ny} con ese x. Predicción: para <em>un</em> caso
                      individual, por eso es más ancho.
                    </p>
                  </>
                ) : pred ? (
                  <>
                    <div className="num font-semibold text-white text-[36px] leading-none mt-4">
                      ŷ = {fmt(pred.yGorro, 2)}
                    </div>
                    <div className="num text-[12px] text-[var(--muted)] mt-2 break-words">
                      {fmt(r.b0, 4)} {r.b1 < 0 ? "−" : "+"} {fmt(Math.abs(r.b1), 4)}({fmt(pred.x0)}) = {fmt(pred.yGorro, 4)}
                    </div>
                    <p className="text-[13px] text-white leading-relaxed mt-3">
                      Con {nx} = {fmt(pred.x0)}, el valor estimado de {ny} es{" "}
                      <span className="num font-semibold">{fmt(pred.yGorro, 2)}{uy ? ` ${uy}` : ""}</span>.
                    </p>

                    {pred.extrapola && (
                      <p className="mt-3 rounded-[var(--r-sm)] border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3 py-2 text-[12px] text-[#fcd34d] leading-relaxed">
                        x₀ está fuera del rango observado ({fmt(r.minX)} a {fmt(r.maxX)}). Esto es extrapolar:
                        nada garantiza que la relación siga siendo lineal allá.
                      </p>
                    )}

                    <div className="mt-4 pt-4 border-t border-[var(--border)] space-y-3 text-[12.5px]">
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[var(--muted)]">Intervalo de confianza {confianzaPct}%</span>
                          <span className="num text-white">[{fmt(pred.confianza[0], 2)}, {fmt(pred.confianza[1], 2)}]</span>
                        </div>
                        <p className="text-[11.5px] text-[var(--muted-2)] mt-0.5">
                          Para el <em>promedio</em> de {ny} de todos los casos con x = {fmt(pred.x0)}.
                        </p>
                      </div>
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[var(--muted)]">Intervalo de predicción {confianzaPct}%</span>
                          <span className="num text-white">[{fmt(pred.prediccion[0], 2)}, {fmt(pred.prediccion[1], 2)}]</span>
                        </div>
                        <p className="text-[11.5px] text-[var(--muted-2)] mt-0.5">
                          Para <em>un</em> caso individual. Es más ancho porque cada caso varía por su cuenta.
                        </p>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="mt-3 text-[12.5px] text-[var(--muted)]">Escribe un valor de x para estimar y.</p>
                )}
              </Card>
            </div>
          </Capitulo>
          )}

          {/* ════════════ II · EL CÁLCULO ════════════ */}
          {capitulo === "calculo" && (
          <Capitulo id="calculo">
            <Encabezado
              eyebrow="Tabla de cálculo"
              titulo="Columna por columna"
              nota="Las mismas columnas de la hoja de clase. Debajo de cada fórmula está el nombre con el que se trabaja en Excel."
            />
            <Card pad="sm">
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px] border-collapse whitespace-nowrap">
                  <thead>
                    <tr>
                      <th className="sticky left-0 bg-[var(--surface)] z-10" />
                      {grupos.map(g => (
                        <th key={g.nombre} colSpan={g.span}
                          className="text-left px-2 pb-1.5 text-[10.5px] font-medium uppercase tracking-[0.14em] text-[var(--muted-2)]">
                          <span className="block border-b border-[var(--border)] pb-1.5">
                            {g.nombre}{g.nombre === "Residuos" && <span className="normal-case tracking-normal"> · extra</span>}
                          </span>
                        </th>
                      ))}
                    </tr>
                    <tr>
                      <th className="sticky left-0 bg-[var(--surface)] z-10 text-left label font-medium px-3 pb-2.5 align-bottom">
                        {"Etiqueta"}
                      </th>
                      {columnas.map((c, j) => (
                        <th key={j} className="text-right px-2 pb-2.5 align-bottom">
                          <div className="num text-[12.5px] font-medium whitespace-pre-line leading-snug" style={{ color: c.tono ?? "#f4f4f7" }}>{c.math}</div>
                          <div title={c.clase} className="text-[10.5px] font-normal text-[var(--muted-2)] mt-0.5 max-w-[96px] ml-auto truncate">
                            {c.clase}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.filas.map((f, i) => {
                      const id = validas[i].id;
                      const activa = id === seleccion;
                      return (
                        <tr
                          key={id}
                          tabIndex={0}
                          onClick={() => alternar(id)}
                          onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternar(id); } }}
                          aria-selected={activa}
                          className={cn(
                            "border-t border-[var(--border)] cursor-pointer transition-colors outline-none focus-visible:bg-white/[.04]",
                            activa ? "bg-[var(--accent)]/[.10]" : "hover:bg-white/[.025]",
                          )}
                        >
                          <td className={cn(
                            "sticky left-0 z-10 px-3 py-2 text-left",
                            activa ? "bg-[#17142a] text-white" : "bg-[var(--surface)] text-[var(--muted)]",
                          )}>
                            {activa && <span className="inline-block h-1.5 w-1.5 rounded-full mr-2 align-middle" style={{ background: C_SELECCION }} />}
                            {f.etiqueta}
                          </td>
                          {columnas.map((c, j) => (
                            <td key={j} className="num text-right px-2 py-2"
                              style={{ color: c.tono ?? (activa ? "#ffffff" : "#d4d4dc") }}>
                              {fmtTabla(c.v[i], c.d)}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-[var(--border-strong)]">
                      <td className="sticky left-0 bg-[var(--surface)] z-10 px-3 pt-3 pb-1 text-left text-[12px] font-medium text-white">
                        Promedio / suma
                      </td>
                      {columnas.map((c, j) => (
                        <td key={j} className="num text-right px-2 pt-3 pb-1">
                          {c.pie && (
                            <>
                              <div className="text-[10.5px] text-[var(--muted-2)]">{c.pie.k}</div>
                              <div className="font-semibold" style={{ color: c.tono ?? "#ffffff" }}>
                                {fmtTabla(c.pie.v, c.dPie)}
                              </div>
                            </>
                          )}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="mt-3 pt-3 border-t border-[var(--border)] text-[12px] text-[var(--muted-2)] leading-relaxed">
                Haz clic en una fila para marcar ese punto en la gráfica. Las dos últimas columnas no
                vienen en la hoja de clase: son los residuos, y su suma da directamente la SCE.
              </p>
            </Card>

            <Encabezado eyebrow="Desarrollo" titulo="Mínimos cuadrados, paso a paso" />
            <Card pad="lg">
              <ol className="space-y-6 text-[13.5px]">
                <li className="flex gap-4">
                  <span className="step-num shrink-0">1</span>
                  <div className="flex-1 min-w-0">
                    <div className="label mb-2">Promedios</div>
                    <BlockMath math={`\\bar{x} = \\frac{\\sum x_i}{n} = \\frac{${fmt(r.mediaX * r.n, 4)}}{${r.n}} = ${fmt(r.mediaX, 4)} \\qquad \\bar{y} = \\frac{\\sum y_i}{n} = \\frac{${fmt(r.mediaY * r.n, 4)}}{${r.n}} = ${fmt(r.mediaY, 4)}`} />
                  </div>
                </li>
                <li className="flex gap-4">
                  <span className="step-num shrink-0">2</span>
                  <div className="flex-1 min-w-0">
                    <div className="label mb-2">Pendiente</div>
                    <BlockMath math={`b_1 = \\frac{\\sum (x_i-\\bar{x})(y_i-\\bar{y})}{\\sum (x_i-\\bar{x})^2} = \\frac{${fmt(r.Sxy, 4)}}{${fmt(r.Sxx, 4)}} = ${fmt(r.b1, 4)}`} />
                    <p className="text-[var(--muted)] leading-relaxed mt-1">
                      El numerador es la suma de la columna «multiplicación» y el denominador la de
                      «(Xi − prom x)^2».
                    </p>
                  </div>
                </li>
                <li className="flex gap-4">
                  <span className="step-num shrink-0">3</span>
                  <div className="flex-1 min-w-0">
                    <div className="label mb-2">Ordenada al origen</div>
                    <BlockMath math={`b_0 = \\bar{y} - b_1\\bar{x} = ${fmt(r.mediaY, 4)} - (${fmt(r.b1, 4)})(${fmt(r.mediaX, 4)}) = ${fmt(r.b0, 4)}`} />
                  </div>
                </li>
                <li className="flex gap-4">
                  <span className="step-num shrink-0">4</span>
                  <div className="flex-1 min-w-0">
                    <div className="label mb-2">Ecuación estimada</div>
                    <BlockMath math={ecuacionTex(r.b0, r.b1, 4)} />
                  </div>
                </li>
                <li className="flex gap-4">
                  <span className="step-num shrink-0">5</span>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="label mb-2">Sumas de cuadrados</div>
                    <BlockMath math={`STC = \\sum (y_i-\\bar{y})^2 = ${fmt(r.STC, 4)}`} />
                    <BlockMath math={`\\color{#22d3ee}{SCR = \\sum (\\hat{y}_i-\\bar{y})^2 = ${fmt(r.SCR, 4)}}`} />
                    <BlockMath math={`\\color{#f59e0b}{SCE = \\sum (y_i-\\hat{y}_i)^2 = ${fmt(r.SCE, 4)}}`} />
                    <p className="text-[var(--muted)] leading-relaxed pt-1">
                      <span className="text-white">STC</span>, suma total de cuadrados: cuánto varía {ny} en total.{" "}
                      <span style={{ color: C_EXPLICADO }}>SCR</span>, suma de cuadrados de la regresión: la
                      parte que explica la recta.{" "}
                      <span style={{ color: C_ERROR }}>SCE</span>, suma de cuadrados del error: lo que la recta
                      no alcanza a explicar.
                    </p>
                    <p className="text-[12.5px] text-[var(--muted)]">
                      Verificación:{" "}
                      <span className="num text-white">
                        {fmtTabla(r.SCR, 2)} + {fmtTabla(r.SCE, 2)} = {fmtTabla(r.SCR + r.SCE, 2)}
                      </span>
                      , igual a STC.
                    </p>
                  </div>
                </li>
                <li className="flex gap-4">
                  <span className="step-num shrink-0">6</span>
                  <div className="flex-1 min-w-0">
                    <div className="label mb-2">Coeficientes de determinación y correlación</div>
                    <BlockMath math={`r^2 = \\frac{SCR}{STC} = \\frac{${fmt(r.SCR, 4)}}{${fmt(r.STC, 4)}} = ${fmt(r.r2, 4)} \\qquad r = ${r.b1 < 0 ? "-" : "+"}\\sqrt{r^2} = ${fmt(r.r, 4)}`} />
                    <p className="text-[var(--muted)] leading-relaxed mt-1">
                      La raíz toma el signo de la pendiente b₁: si la recta baja, r es negativo.
                    </p>
                  </div>
                </li>
              </ol>
            </Card>
          </Capitulo>
          )}

          {/* ════════════ III · LA INFERENCIA ════════════ */}
          {capitulo === "inferencia" && (
          <Capitulo id="inferencia">
            <Encabezado
              eyebrow="Resumen de la regresión"
              titulo="Qué tan bien ajusta la recta"
              nota="Equivale a Análisis de datos › Regresión de Excel, con los nombres de cada valor explicados."
            />
            <Card pad="md">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Stat label="r · correlación" value={fmt(r.r, 4)} hint="Excel: coeficiente de correlación múltiple" size="sm" />
                <Stat label="r² · determinación" value={fmt(r.r2, 4)} hint={`${fmt(pctExplicado, 2)}% de la variación explicada`} size="sm" accent />
                <Stat label="r² ajustado" value={fmt(r.r2Ajustado, 4)} hint="Penaliza por el número de variables" size="sm" />
                <Stat label="Error típico s" value={fmt(r.errorTipico, 4)} hint={`s = √CME · n = ${r.n} observaciones`} size="sm" />
              </div>

              {Number.isFinite(pctExplicado) && (
                <div className="mt-6">
                  <div className="flex items-baseline justify-between text-[12px] mb-2">
                    <span style={{ color: C_EXPLICADO }}>SCR · explicado por la recta · {fmt(pctExplicado, 2)}%</span>
                    <span style={{ color: C_ERROR }}>SCE · error · {fmt(100 - pctExplicado, 2)}%</span>
                  </div>
                  <div className="flex h-3 rounded-full overflow-hidden bg-[var(--surface-2)]" role="img"
                    aria-label={`${fmt(pctExplicado, 2)}% explicado, ${fmt(100 - pctExplicado, 2)}% error`}>
                    <div style={{ width: `${pctExplicado}%`, background: C_EXPLICADO }} />
                    <div style={{ width: `${100 - pctExplicado}%`, background: C_ERROR, opacity: 0.85 }} />
                  </div>
                  <p className="num text-[12px] text-[var(--muted)] mt-2">
                    STC = {fmtTabla(r.STC, 2)} = {fmtTabla(r.SCR, 2)} + {fmtTabla(r.SCE, 2)}
                  </p>
                </div>
              )}
            </Card>

            <Encabezado
              eyebrow="Análisis de varianza"
              titulo="¿La relación es significativa?"
              nota="Misma idea que en ANOVA: comparar la variación que explica el modelo contra la que queda como error."
            />
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
              <Card pad="md" className="lg:col-span-3">
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] border-collapse whitespace-nowrap">
                    <thead>
                      <tr className="text-left">
                        <th className="label font-medium pb-2.5 pr-4">Fuente</th>
                        <th className="label font-medium pb-2.5 pr-4 text-right">gl</th>
                        <th className="label font-medium pb-2.5 pr-4 text-right">Suma de cuadrados</th>
                        <th className="label font-medium pb-2.5 pr-4 text-right">Cuadrado medio</th>
                        <th className="label font-medium pb-2.5 pr-4 text-right">F</th>
                        <th className="label font-medium pb-2.5 text-right">Valor p</th>
                      </tr>
                    </thead>
                    <tbody className="text-white">
                      <tr className="border-t border-[var(--border)]">
                        <td className="py-3 pr-4">Regresión</td>
                        <td className="num py-3 pr-4 text-right">{r.glRegresion}</td>
                        <td className="num py-3 pr-4 text-right" style={{ color: C_EXPLICADO }}>SCR = {fmtTabla(r.SCR, 2)}</td>
                        <td className="num py-3 pr-4 text-right">CMR = {fmtTabla(r.CMR, 2)}</td>
                        <td className="num py-3 pr-4 text-right font-semibold">{fmtInf(r.F, 2)}</td>
                        <td className="num py-3 text-right">{fmtP(r.valorP)}</td>
                      </tr>
                      <tr className="border-t border-[var(--border)]">
                        <td className="py-3 pr-4">Error <span className="text-[var(--muted-2)]">(residuos)</span></td>
                        <td className="num py-3 pr-4 text-right">{r.glError}</td>
                        <td className="num py-3 pr-4 text-right" style={{ color: C_ERROR }}>SCE = {fmtTabla(r.SCE, 2)}</td>
                        <td className="num py-3 pr-4 text-right">CME = {fmtTabla(r.CME, 2)}</td>
                        <td /><td />
                      </tr>
                      <tr className="border-t border-[var(--border-strong)]">
                        <td className="py-3 pr-4 font-medium">Total</td>
                        <td className="num py-3 pr-4 text-right font-medium">{r.glTotal}</td>
                        <td className="num py-3 pr-4 text-right font-medium">STC = {fmtTabla(r.STC, 2)}</td>
                        <td /><td /><td />
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 pt-4 border-t border-[var(--border)] space-y-1 text-[12px]">
                  <BlockMath math={`CMR = \\frac{SCR}{1} = ${fmt(r.CMR, 2)} \\qquad CME = \\frac{SCE}{n-2} = \\frac{${fmt(r.SCE, 2)}}{${r.glError}} = ${fmt(r.CME, 2)}`} />
                  <BlockMath math={`F = \\frac{CMR}{CME} = \\frac{${fmt(r.CMR, 2)}}{${fmt(r.CME, 2)}} = ${fmtInf(r.F, 4).replace("∞", "\\infty")}`} />
                </div>
                <div className="mt-4 rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--surface-2)]/45 px-3.5 py-3 text-[12px] text-[var(--muted)] leading-relaxed">
                  <span className="text-white font-medium">Ojo con Excel.</span> En la versión en español, la
                  columna «Valor crítico de F» <span className="text-white">no es el valor crítico: es el valor p</span>{" "}
                  ({fmtP(r.valorP)}). El valor crítico real es{" "}
                  <span className="num text-white">F<sub>{alphaTxt}</sub>(1, {r.glError}) = {fmt(fCrit, 4)}</span>.
                </div>
              </Card>

              <Card tone="elevated" pad="md" className="lg:col-span-2">
                <div className="label mb-2">Hipótesis</div>
                <BlockMath math={`H_0: \\beta_1 = 0 \\qquad H_1: \\beta_1 \\neq 0`} />
                <p className="text-[12px] text-[var(--muted)] mt-1.5 leading-relaxed">
                  H₀ dice que {nx} no sirve para explicar {ny}: la recta verdadera sería horizontal.
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Stat label="F calculada" value={fmtInf(r.F, 3)} size="sm" />
                  <Stat label={`F crítica (α = ${alphaTxt})`} value={fmt(fCrit, 3)} size="sm" />
                </div>
                <div className={cn(
                  "mt-4 rounded-[var(--r-md)] border px-4 py-3.5",
                  seRechaza ? "border-[var(--accent-2)]/45 bg-[var(--accent-2)]/10" : "border-[var(--border-strong)] bg-[var(--surface-2)]/55",
                )}>
                  <div className="label mb-1.5">Decisión</div>
                  <p className="text-[13.5px] text-white leading-relaxed">
                    {!alphaValido ? (
                      <span className="text-[var(--muted)]">Escribe un nivel de significancia válido para poder decidir.</span>
                    ) : seRechaza ? (
                      <>
                        Se <span className="font-semibold">rechaza</span> H₀: con α = {alphaTxt} hay evidencia de
                        una relación lineal significativa entre {nx} y {ny}.
                      </>
                    ) : (
                      <>
                        <span className="font-semibold">No se rechaza</span> H₀: con α = {alphaTxt} no hay
                        evidencia suficiente de una relación lineal entre {nx} y {ny}.
                      </>
                    )}
                  </p>
                  {alphaValido && (
                    <p className="num text-[12px] text-[var(--muted)] mt-2">
                      {fmtInf(r.F, 3)} {seRechaza ? ">" : "≤"} {fmt(fCrit, 3)} · p = {fmtP(r.valorP)} {r.valorP < alpha ? "<" : "≥"} {alphaTxt}
                    </p>
                  )}
                </div>
              </Card>
            </div>

            <Encabezado
              eyebrow="Coeficientes"
              titulo="Prueba t e intervalos"
              nota="La tabla inferior de Excel. Cada coeficiente se prueba contra cero por separado."
            />
            <Card pad="md">
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] border-collapse whitespace-nowrap">
                  <thead>
                    <tr className="text-left">
                      <th className="label font-medium pb-2.5 pr-4">Término</th>
                      <th className="label font-medium pb-2.5 pr-4 text-right">Coeficiente</th>
                      <th className="label font-medium pb-2.5 pr-4 text-right">Error típico</th>
                      <th className="label font-medium pb-2.5 pr-4 text-right">t</th>
                      <th className="label font-medium pb-2.5 pr-4 text-right">Valor p</th>
                      <th className="label font-medium pb-2.5 pr-4 text-right">Inferior {confianzaPct}%</th>
                      <th className="label font-medium pb-2.5 pr-4 text-right">Superior {confianzaPct}%</th>
                      <th className="label font-medium pb-2.5 text-right">¿Significativo?</th>
                    </tr>
                  </thead>
                  <tbody className="text-white">
                    {[
                      { nombre: "b₀ · ordenada", excel: "Intercepción", b: r.b0, ee: r.eeB0, t: r.tB0, p: r.pB0 },
                      { nombre: "b₁ · pendiente", excel: "Variable X 1", b: r.b1, ee: r.eeB1, t: r.tB1, p: r.pB1 },
                    ].map(c => {
                      const sig = alphaValido && Number.isFinite(c.p) ? c.p < alpha : null;
                      return (
                        <tr key={c.nombre} className="border-t border-[var(--border)]">
                          <td className="py-3 pr-4">
                            {c.nombre}
                            <div className="text-[11px] text-[var(--muted-2)]">Excel: {c.excel}</div>
                          </td>
                          <td className="num py-3 pr-4 text-right font-semibold">{fmtTabla(c.b, 4)}</td>
                          <td className="num py-3 pr-4 text-right">{fmtTabla(c.ee, 4)}</td>
                          <td className="num py-3 pr-4 text-right">{fmtInf(c.t, 4)}</td>
                          <td className="num py-3 pr-4 text-right">{fmtP(c.p)}</td>
                          <td className="num py-3 pr-4 text-right">{fmtTabla(c.b - tCrit * c.ee, 4)}</td>
                          <td className="num py-3 pr-4 text-right">{fmtTabla(c.b + tCrit * c.ee, 4)}</td>
                          <td className="py-3 text-right">
                            {sig === null ? "—" : (
                              <span className={cn("text-[12px] px-2 py-0.5 rounded-full border",
                                sig ? "border-[var(--accent-2)]/45 text-[var(--accent-2)]" : "border-[var(--border-strong)] text-[var(--muted)]")}>
                                {sig ? "Sí" : "No"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-5 pt-5 border-t border-[var(--border)] grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 text-[13px]">
                <div className="min-w-0">
                  <div className="label mb-2">Error típico de la pendiente</div>
                  <BlockMath math={`s_{b_1} = \\frac{s}{\\sqrt{\\sum (x_i-\\bar{x})^2}} = \\frac{${fmt(r.errorTipico, 4)}}{\\sqrt{${fmt(r.Sxx, 4)}}} = ${fmt(r.eeB1, 4)}`} />
                </div>
                <div className="min-w-0">
                  <div className="label mb-2">Estadístico de prueba</div>
                  <BlockMath math={`t = \\frac{b_1}{s_{b_1}} = \\frac{${fmt(r.b1, 4)}}{${fmt(r.eeB1, 4)}} = ${fmtInf(r.tB1, 4).replace("∞", "\\infty")}`} />
                </div>
                <div className="min-w-0 md:col-span-2">
                  <div className="label mb-2">Intervalo de confianza para β₁</div>
                  <BlockMath math={`b_1 \\pm t_{${alphaValido ? fmt(alpha / 2, 4) : "\\alpha/2"},\\,${r.glError}}\\; s_{b_1} = ${fmt(r.b1, 4)} \\pm (${fmt(tCrit, 4)})(${fmt(r.eeB1, 4)}) \\;\\Rightarrow\\; [${fmt(r.b1 - tCrit * r.eeB1, 4)},\\ ${fmt(r.b1 + tCrit * r.eeB1, 4)}]`} />
                </div>
              </div>
              <p className="mt-4 text-[12px] text-[var(--muted)] leading-relaxed">
                Dato curioso: en regresión simple la prueba t de la pendiente y la F del ANOVA son la misma
                prueba, porque{" "}
                <span className="num text-white">t² = {fmt(r.tB1 ** 2, 4)} = F</span>. Por eso sus valores p
                coinciden.
              </p>
            </Card>

          </Capitulo>
          )}
          {/* ════════════ IV · SUPUESTOS ════════════ */}
          {capitulo === "supuestos" && diag && (
          <Capitulo id="supuestos">
            <Encabezado
              eyebrow="Supuestos del error"
              titulo="¿Se cumplen los supuestos?"
              nota="Toca un supuesto para ver la gráfica que lo revisa."
            />
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
              {/* Lista de supuestos */}
              <Card pad="sm" className="lg:col-span-2 space-y-3">
                <div className="px-1 pt-1">
                  <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
                    El modelo supone que cada dato es la recta verdadera más un error aleatorio:
                  </p>
                  <BlockMath math={`y = \\beta_0 + \\beta_1 x + \\varepsilon`} />
                  <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
                    y que ese error <InlineMath math="\varepsilon" /> cumple cuatro condiciones:
                  </p>
                </div>
                <div className="space-y-1.5">
                  {SUPUESTOS.map((s, i) => {
                    const activo = s.id === supuesto;
                    return (
                      <button
                        key={s.id}
                        onClick={() => elegirSupuesto(s.id)}
                        aria-pressed={activo}
                        className={cn(
                          "w-full text-left rounded-[var(--r-md)] border px-3.5 py-3 transition-colors",
                          activo
                            ? "border-[var(--accent)]/45 bg-[var(--accent)]/[.08]"
                            : "border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-white/[.015]",
                        )}
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="flex items-baseline gap-2.5">
                            <span className={cn("num text-[11.5px]", activo ? "text-[var(--accent)]" : "text-[var(--muted-2)]")}>
                              {i + 1}
                            </span>
                            <span className={cn("text-[13.5px] font-medium", activo ? "text-white" : "text-[var(--muted)]")}>
                              {s.titulo}
                            </span>
                          </span>
                          <span className={cn("text-[12px] shrink-0", activo ? "text-white" : "text-[var(--muted-2)]")}>
                            <InlineMath math={s.tex} />
                          </span>
                        </div>
                        <p className="text-[12px] text-[var(--muted-2)] leading-snug mt-1 pl-[22px]">{s.idea}</p>
                      </button>
                    );
                  })}
                </div>
              </Card>

              {/* Visor de la gráfica */}
              {(() => {
                const s = SUPUESTOS.find(x => x.id === supuesto)!;
                const v = VISTAS[vista];
                const g = graficaVista;
                return (
                  <Card pad="md" className="lg:col-span-3">
                    <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
                      <div>
                        <div className="label">Revisa: {s.titulo.toLowerCase()}</div>
                        <CardTitle className="mt-1">{v.titulo}</CardTitle>
                      </div>
                      {s.vistas.length > 1 && (
                        <Segmentos
                          etiqueta="Gráfica"
                          valor={vista}
                          onCambio={setVista}
                          opciones={s.vistas.map(id => ({ id, t: VISTAS[id].corto }))}
                        />
                      )}
                    </div>
                    <PlotClient
                      data={g.data}
                      onClick={alClicPunto}
                      layout={g.layout}
                      config={{ displayModeBar: false, responsive: true }}
                      useResizeHandler
                      style={{ width: "100%" }}
                    />
                    <div className="mt-4 pt-4 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 gap-4 text-[12.5px] leading-relaxed">
                      <div>
                        <div className="label mb-1">Cómo leerla</div>
                        <p className="text-white">{v.como}</p>
                      </div>
                      <div>
                        <div className="label mb-1">Señal de alerta</div>
                        <p className="text-[var(--muted)]">{v.alerta}</p>
                      </div>
                    </div>
                    {g.dato && (
                      <p className="num mt-3 pt-3 border-t border-[var(--border)] text-[12px] text-[var(--muted)]">
                        {g.dato}
                      </p>
                    )}
                  </Card>
                );
              })()}
            </div>

            <Encabezado
              eyebrow="Análisis de los residuales"
              titulo="Residuos dato por dato"
              nota="Las mismas tablas que agrega Excel al marcar «Residuos», «Residuos estándares» y «Gráfico de probabilidad normal»."
            />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
              <Card pad="sm" className="lg:col-span-2">
                <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                  <table className="w-full text-[12.5px] border-collapse whitespace-nowrap">
                    <thead className="sticky top-0 bg-[var(--surface)] z-10">
                      <tr>
                        {[
                          { t: "Observación", e: "" },
                          { t: "x", e: nombreX },
                          { t: "Pronóstico ŷ", e: "" },
                          { t: "Residuo", e: "y − ŷ" },
                          { t: "Residuo estándar", e: "(y − ŷ) / s" },
                        ].map((h, j) => (
                          <th key={j} className={cn("px-2.5 pb-2.5 align-bottom font-medium", j <= 1 ? "text-left" : "text-right")}>
                            <div className="label">{h.t}</div>
                            {h.e && <div className="text-[10.5px] font-normal text-[var(--muted-2)] mt-0.5 max-w-[130px] truncate" title={h.e}>{h.e}</div>}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {r.filas.map((f, i) => {
                        const id = validas[i].id;
                        const activa = id === seleccion;
                        const e = diag.estandarizados[i];
                        return (
                          <tr
                            key={id}
                            tabIndex={0}
                            onClick={() => alternar(id)}
                            onKeyDown={ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); alternar(id); } }}
                            aria-selected={activa}
                            className={cn(
                              "border-t border-[var(--border)] cursor-pointer transition-colors outline-none focus-visible:bg-white/[.04]",
                              activa ? "bg-[var(--accent)]/[.10]" : "hover:bg-white/[.025]",
                            )}
                          >
                            <td className="px-2.5 py-2 text-[var(--muted)]">
                              <span className="num text-[var(--muted-2)] mr-2">{i + 1}</span>{f.etiqueta}
                            </td>
                            <td className="num px-2.5 py-2 text-[#d4d4dc]">{fmt(f.x)}</td>
                            <td className="num px-2.5 py-2 text-right" style={{ color: C_EXPLICADO }}>{fmtTabla(f.yGorro, 4)}</td>
                            <td className="num px-2.5 py-2 text-right" style={{ color: C_ERROR }}>{fmtTabla(f.residuo, 4)}</td>
                            <td className={cn("num px-2.5 py-2 text-right", Math.abs(e) > 2 ? "text-[#fca5a5] font-semibold" : "text-white")}>
                              {fmtTabla(e, 4)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 pt-3 border-t border-[var(--border)] text-[12px] text-[var(--muted-2)] leading-relaxed">
                  s es la desviación estándar de los residuos,{" "}
                  <span className="num text-[var(--muted)]">√(SCE / (n − 1)) = {fmt(diag.desvResiduos, 4)}</span>, como en Excel.
                  Los residuos estándar mayores que 2 en valor absoluto se marcan en rojo.
                </p>
              </Card>

              <Card pad="sm">
                <div className="label px-1 mb-2">Resultados de datos de probabilidad</div>
                <div className="max-h-[420px] overflow-y-auto">
                  <table className="w-full text-[12.5px] border-collapse">
                    <thead className="sticky top-0 bg-[var(--surface)] z-10">
                      <tr>
                        <th className="px-2.5 pb-2 text-left label font-medium">Percentil</th>
                        <th className="px-2.5 pb-2 text-right label font-medium">{nombreY || "y"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diag.excel.map((p, i) => (
                        <tr key={i} className="border-t border-[var(--border)]">
                          <td className="num px-2.5 py-1.5 text-[var(--muted)]">{fmt(p.percentil, 4)}</td>
                          <td className="num px-2.5 py-1.5 text-right text-white">{fmt(p.y)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 pt-3 border-t border-[var(--border)] text-[12px] text-[var(--muted-2)] leading-relaxed">
                  Percentil = 100(i − 0.5)/n, con los valores de y ordenados de menor a mayor.
                </p>
              </Card>
            </div>
          </Capitulo>
          )}
        </>
      )}
    </div>
  );
}
