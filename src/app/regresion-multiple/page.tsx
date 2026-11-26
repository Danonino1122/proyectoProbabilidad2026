"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { BlockMath, InlineMath } from "react-katex";
import { Plus, Trash2, RotateCcw, ClipboardPaste, Eraser, X } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input, Textarea } from "@/components/ui/Input";
import { Stat } from "@/components/ui/Stat";
import type { Data, Layout, PlotMouseEvent } from "plotly.js";
import PlotClient, { darkLayout } from "@/components/PlotClient";
import {
  calcularRegresionMultiple, predecirMultiple, tCriticoMultiple, fCriticoMultiple,
  leerTablaMultiple, type RolColumna, type Matriz,
} from "@/lib/regresionMultiple";
import { leerNumero, diagnosticar } from "@/lib/regresion";
import { invNormal } from "@/lib/normal";
import { cn, fmt } from "@/lib/utils";
import {
  C_EXPLICADO, C_ERROR, C_SELECCION, C_PUNTO,
  fmtTabla, decimalesPara, decimalesOriginales, fmtP, pTxt, fmtInf, enOracion,
  botonPrimario, botonSecundario, Capitulo, BarraCapitulos, subirAPestanas,
  Segmentos, Encabezado, Chip, SelectorAlpha, Significativo, type CapituloDef,
} from "@/components/regresion/piezas";

// ── Datos ───────────────────────────────────────────────

interface Variable {
  id: number;
  nombre: string;
  unidad: string;
}

interface FilaCampo {
  id: number;
  etiqueta: string;
  xs: string[];
  y: string;
}

interface PrediccionCampo {
  id: number;
  xs: string[];
}

const MAX_X = 5;
const PANTALLA_ANGOSTA = "(max-width: 640px)";
const suscribirAngosto = (avisar: () => void) => {
  const m = window.matchMedia(PANTALLA_ANGOSTA);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
};
const esAngosto = () => window.matchMedia(PANTALLA_ANGOSTA).matches;
const SUB = ["₁", "₂", "₃", "₄", "₅"];
const xNom = (j: number) => `x${SUB[j]}`;

/** Ejemplo clásico de libro (Anderson, Sweeney y Williams): tiempo de los viajes
 *  de una empresa de transporte según la distancia y el número de entregas. */
const VARIABLES_EJEMPLO: Variable[] = [
  { id: 1, nombre: "Distancia recorrida", unidad: "milla" },
  { id: 2, nombre: "Número de entregas", unidad: "entrega" },
];
const EJEMPLO_VIAJES: FilaCampo[] = [
  [100, 4, 9.3], [50, 3, 4.8], [100, 4, 8.9], [100, 2, 6.5], [50, 2, 4.2],
  [80, 2, 6.2], [75, 3, 7.4], [65, 4, 6.0], [90, 3, 7.6], [90, 2, 6.1],
].map(([a, b, y], i) => ({ id: i + 1, etiqueta: `Viaje ${i + 1}`, xs: [String(a), String(b)], y: y.toFixed(1) }));
const PREDICCION_EJEMPLO: PrediccionCampo[] = [{ id: 1, xs: ["75", "3"] }];

/** "a", "a y b", "a, b y c" */
const listaConY = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`;

const ecuacionMultiple = (b: number[], d: number) =>
  `ŷ = ${fmt(b[0], d)}` + b.slice(1).map((bj, j) => ` ${bj < 0 ? "−" : "+"} ${fmt(Math.abs(bj), d)}${xNom(j)}`).join("");
const ecuacionMultipleTex = (b: number[], d: number) =>
  `\\hat{y} = ${fmt(b[0], d)}` + b.slice(1).map((bj, j) => ` ${bj < 0 ? "-" : "+"} ${fmt(Math.abs(bj), d)}\\,x_{${j + 1}}`).join("");

/** Decimales para mostrar una matriz: enteros sin decimales; valores muy chicos
 *  (como los de la inversa) con suficientes decimales para no verse en cero. */
function decimalesMatriz(valores: number[]): number {
  const finitos = valores.filter(Number.isFinite);
  if (finitos.every(v => Math.abs(v - Math.round(v)) < 1e-9)) return 0;
  const noCero = finitos.map(Math.abs).filter(v => v > 1e-12);
  const min = Math.min(...noCero);
  if (min >= 1) return Math.max(...noCero) >= 100 ? 2 : 4;
  return Math.min(8, Math.max(4, Math.ceil(-Math.log10(min)) + 3));
}


// ── Capítulos ───────────────────────────────────────────

type CapituloId = "modelo" | "calculo" | "inferencia" | "supuestos";

const CAPITULOS: CapituloDef<CapituloId>[] = [
  { id: "modelo", n: "I", t: "El modelo", corto: "Modelo", d: "Gráfica, ecuación, lectura y predicción" },
  { id: "calculo", n: "II", t: "El cálculo", corto: "Cálculo", d: "Las matrices paso a paso" },
  { id: "inferencia", n: "III", t: "La inferencia", corto: "Inferencia", d: "R² ajustado, F global y pruebas t" },
  { id: "supuestos", n: "IV", t: "Supuestos", corto: "Supuestos", d: "Residuos y supuestos del error" },
];

// ── Supuestos del error y las gráficas que los revisan ──

type VistaId = "yhat-residuo" | "x-residuo" | "yhat-estandar" | "orden" | "normal-residuos" | "normal-excel";
type SupuestoId = "media" | "varianza" | "independencia" | "normalidad";

const VISTAS: Record<VistaId, { corto: string; titulo: string; como: string; alerta: string }> = {
  "yhat-residuo": {
    corto: "ŷ contra y − ŷ",
    titulo: "ŷ contra los residuos y − ŷ",
    como: "Es la gráfica principal en regresión múltiple: resume todas las x en una sola. Si el modelo es adecuado, los puntos forman una banda horizontal pareja alrededor de 0.",
    alerta: "Una curva (falta algún término, la relación no es lineal) o un embudo que se abre o se cierra (la varianza no es constante).",
  },
  "x-residuo": {
    corto: "Cada x contra y − ŷ",
    titulo: "Cada variable x contra los residuos",
    como: "Los residuos contra una sola variable. Es lo que hace Excel al marcar «Gráfico de residuales»: una gráfica por cada x.",
    alerta: "Una forma curva contra una x en particular indica que esa variable no entra de forma lineal (quizá le falta un término al cuadrado).",
  },
  "yhat-estandar": {
    corto: "Estandarizados",
    titulo: "ŷ contra los residuales estandarizados",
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
    idea: "En promedio el error no se inclina ni hacia arriba ni hacia abajo del plano.",
    vistas: ["yhat-residuo", "x-residuo"] },
  { id: "varianza", titulo: "Varianza constante", tex: "\\operatorname{Var}(\\varepsilon) = \\sigma^2",
    idea: "La dispersión del error es la misma para cualquier combinación de las x.",
    vistas: ["yhat-residuo", "x-residuo"] },
  { id: "independencia", titulo: "Independencia", tex: "\\varepsilon_i \\text{ independientes}",
    idea: "El error de un dato no influye en el de ningún otro.",
    vistas: ["orden"] },
  { id: "normalidad", titulo: "Normalidad", tex: "\\varepsilon \\sim N(0,\\ \\sigma^2)",
    idea: "Los errores siguen una distribución normal.",
    vistas: ["yhat-estandar", "normal-residuos", "normal-excel"] },
];

// ── Matriz con corchetes ────────────────────────────────

function MatrizVista({ nombre, valores, encabezados, etiquetasFila, decimales, tono, alto = 300 }: {
  nombre: React.ReactNode;
  valores: Matriz;
  encabezados?: string[];
  etiquetasFila?: string[];
  decimales?: number;
  tono?: string;
  alto?: number;
}) {
  const d = decimales ?? decimalesMatriz(valores.flat());
  const filas = valores.length, cols = valores[0]?.length ?? 0;
  return (
    <figure className="inline-flex flex-col gap-1.5 max-w-full min-w-0">
      <figcaption className="flex items-baseline gap-2 text-[12.5px] text-white">
        {nombre}
        <span className="num text-[10.5px] text-[var(--muted-2)]">{filas} × {cols}</span>
      </figcaption>
      <div className="relative max-w-full">
        <span aria-hidden className="pointer-events-none absolute left-0 inset-y-0 w-[7px] border-l-[1.5px] border-y-[1.5px] border-[var(--muted-2)] rounded-l-[3px]" />
        <span aria-hidden className="pointer-events-none absolute right-0 inset-y-0 w-[7px] border-r-[1.5px] border-y-[1.5px] border-[var(--muted-2)] rounded-r-[3px]" />
        <div className="overflow-auto px-2.5 py-1" style={{ maxHeight: alto }}>
          <table className="border-collapse text-[12.5px]">
            {encabezados && (
              <thead className="sticky top-0 bg-[var(--surface)]">
                <tr>
                  {etiquetasFila && <th />}
                  {encabezados.map((h, j) => (
                    <th key={j} className="num px-2 pt-0.5 pb-1 text-right text-[10.5px] font-normal text-[var(--muted-2)] border-b border-[var(--border)]">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {valores.map((fila, i) => (
                <tr key={i}>
                  {etiquetasFila && (
                    <td className="num pl-1 pr-2 py-[3px] text-[11px] text-[var(--muted-2)]">{etiquetasFila[i]}</td>
                  )}
                  {fila.map((v, j) => (
                    <td key={j} className="num px-2 py-[3px] text-right whitespace-nowrap" style={{ color: tono ?? "#e4e4ea" }}>
                      {fmtTabla(v, d)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </figure>
  );
}

/** Nota con la fórmula de Excel que produce cada matriz. */
function EnExcel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[12px] text-[var(--muted-2)] mt-2">
      En Excel: <span className="num text-[var(--muted)]">{children}</span>
    </p>
  );
}

function Paso({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="step-num shrink-0">{n}</span>
      <div className="flex-1 min-w-0">
        <div className="label mb-2">{titulo}</div>
        {children}
      </div>
    </li>
  );
}

const Operador = ({ children }: { children: React.ReactNode }) => (
  <span className="num text-[18px] text-[var(--muted)] self-center px-1">{children}</span>
);

export default function RegresionMultiplePage() {
  const [vars, setVars] = useState<Variable[]>(VARIABLES_EJEMPLO);
  const [filas, setFilas] = useState<FilaCampo[]>(EJEMPLO_VIAJES);
  const [nombreY, setNombreY] = useState("Tiempo de recorrido");
  const [unidadY, setUnidadY] = useState("horas");
  const [alphaRaw, setAlphaRaw] = useState("0.05");
  const [predsCampo, setPredsCampo] = useState<PrediccionCampo[]>(PREDICCION_EJEMPLO);
  const [predActiva, setPredActiva] = useState(1);
  const [seleccion, setSeleccion] = useState<number | null>(null);
  const [verResiduos, setVerResiduos] = useState(true);
  const [vistaModelo, setVistaModelo] = useState<"plano" | "ajuste">("plano");
  const [pegando, setPegando] = useState(false);
  const [textoPegado, setTextoPegado] = useState("");
  const [rolesManual, setRolesManual] = useState<{ texto: string; roles: RolColumna[] } | null>(null);
  const [capitulo, setCapitulo] = useState<CapituloId>("modelo");
  const [supuesto, setSupuesto] = useState<SupuestoId>("media");
  const [vista, setVista] = useState<VistaId>("yhat-residuo");
  const [varResiduo, setVarResiduo] = useState(0);
  const [coefDetalle, setCoefDetalle] = useState(1);

  const irA = (id: CapituloId) => { setCapitulo(id); subirAPestanas(); };
  const elegirSupuesto = (id: SupuestoId) => {
    setSupuesto(id);
    setVista(SUPUESTOS.find(s => s.id === id)!.vistas[0]);
  };

  const k = vars.length;

  // ── Edición de datos ────────────────────────────────
  const nuevoId = (xs: { id: number }[]) => Math.max(0, ...xs.map(f => f.id)) + 1;
  const agregarFila = () => setFilas(fs => [...fs, { id: nuevoId(fs), etiqueta: "", xs: vars.map(() => ""), y: "" }]);
  const quitarFila = (id: number) => {
    setFilas(fs => fs.filter(f => f.id !== id));
    if (seleccion === id) setSeleccion(null);
  };
  const editar = (id: number, cambios: Partial<FilaCampo>) =>
    setFilas(fs => fs.map(f => (f.id === id ? { ...f, ...cambios } : f)));
  const editarX = (id: number, j: number, v: string) =>
    setFilas(fs => fs.map(f => (f.id === id ? { ...f, xs: f.xs.map((x, jj) => (jj === j ? v : x)) } : f)));
  const editarVar = (j: number, cambios: Partial<Variable>) =>
    setVars(vs => vs.map((v, jj) => (jj === j ? { ...v, ...cambios } : v)));

  const agregarVariable = () => {
    if (k >= MAX_X) return;
    setVars(vs => [...vs, { id: nuevoId(vs), nombre: "", unidad: "" }]);
    setFilas(fs => fs.map(f => ({ ...f, xs: [...f.xs, ""] })));
    setPredsCampo(ps => ps.map(p => ({ ...p, xs: [...p.xs, ""] })));
  };
  const quitarVariable = (j: number) => {
    if (k <= 1) return;
    const sin = <T,>(xs: T[]) => xs.filter((_, jj) => jj !== j);
    setVars(vs => sin(vs));
    setFilas(fs => fs.map(f => ({ ...f, xs: sin(f.xs) })));
    setPredsCampo(ps => ps.map(p => ({ ...p, xs: sin(p.xs) })));
    setVarResiduo(0); setCoefDetalle(1);
  };

  const restaurar = () => {
    setVars(VARIABLES_EJEMPLO); setFilas(EJEMPLO_VIAJES);
    setNombreY("Tiempo de recorrido"); setUnidadY("horas");
    setPredsCampo(PREDICCION_EJEMPLO); setPredActiva(1);
    setSeleccion(null); setVarResiduo(0); setCoefDetalle(1);
  };
  const limpiar = () => {
    setFilas(Array.from({ length: k + 2 }, (_, i) => ({ id: i + 1, etiqueta: "", xs: vars.map(() => ""), y: "" })));
    setPredsCampo([{ id: 1, xs: vars.map(() => "") }]); setPredActiva(1);
    setSeleccion(null);
  };

  // ── Pegar desde Excel ───────────────────────────────
  const tabla = useMemo(() => leerTablaMultiple(textoPegado), [textoPegado]);
  const roles = rolesManual?.texto === textoPegado ? rolesManual.roles : (tabla?.roles ?? []);
  const colsX = roles.flatMap((rol, c) => (rol === "x" ? [c] : []));
  const colY = roles.indexOf("y");
  const pegadoValido = !!tabla && tabla.filas.length > 0 && colY >= 0 && colsX.length >= 1 && colsX.length <= MAX_X;
  const cambiarRol = (c: number, rol: RolColumna) => {
    const nuevos = roles.map((r, cc) => {
      if (cc === c) return rol;
      // Solo puede haber una y: la anterior pasa a ser x.
      return rol === "y" && r === "y" ? "x" : r;
    });
    setRolesManual({ texto: textoPegado, roles: nuevos });
  };
  const nombreColumna = (c: number) => tabla?.nombres[c] || `Columna ${c + 1}`;

  const aplicarPegado = () => {
    if (!tabla || !pegadoValido) return;
    const omitida = roles.indexOf("omitir");
    setFilas(tabla.filas.map((f, i) => ({
      id: i + 1,
      // Si se omitió una columna de numeración ("Viaje 1, 2, 3…"), sirve de etiqueta.
      etiqueta: f.etiqueta || (omitida >= 0 ? `${tabla.nombres[omitida]} ${f.valores[omitida]}`.trim() : ""),
      xs: colsX.map(c => f.valores[c]),
      y: f.valores[colY],
    })));
    const conEncabezados = tabla.nombres.some(Boolean);
    setVars(colsX.map((c, j) => ({
      id: j + 1,
      nombre: tabla.nombres[c] || (conEncabezados ? "" : vars[j]?.nombre ?? ""),
      unidad: conEncabezados ? "" : vars[j]?.unidad ?? "",
    })));
    if (tabla.nombres[colY]) { setNombreY(tabla.nombres[colY]); setUnidadY(""); }
    // La predicción arranca en el promedio de cada x: un punto que seguro está dentro de los datos.
    const medias = colsX.map(c => {
      const v = tabla.filas.map(f => leerNumero(f.valores[c])).filter(Number.isFinite);
      return fmt(v.reduce((s, x) => s + x, 0) / v.length, 2);
    });
    setPredsCampo([{ id: 1, xs: medias }]); setPredActiva(1);
    setSeleccion(null); setVarResiduo(0); setCoefDetalle(1);
    setPegando(false); setTextoPegado(""); setRolesManual(null);
  };

  // ── Cálculo ─────────────────────────────────────────
  const entradas = useMemo(
    () => filas.map((f, i) => ({
      id: f.id,
      etiqueta: f.etiqueta.trim() || `Dato ${i + 1}`,
      xs: f.xs.map(leerNumero),
      y: leerNumero(f.y),
    })),
    [filas],
  );
  const validas = useMemo(() => entradas.filter(e => Number.isFinite(e.y) && e.xs.every(Number.isFinite)), [entradas]);
  const nombresX = useMemo(() => vars.map((v, j) => v.nombre.trim() || xNom(j)), [vars]);
  const r = useMemo(() => calcularRegresionMultiple(validas, nombresX), [validas, nombresX]);
  const diag = useMemo(() => (r.ok ? diagnosticar(r, invNormal) : null), [r]);

  const alpha = Number(alphaRaw);
  const alphaValido = alphaRaw.trim() !== "" && Number.isFinite(alpha) && alpha > 0 && alpha < 1;
  const alphaTxt = alphaValido ? fmt(alpha, 4) : "—";
  const confianzaPct = alphaValido ? fmt((1 - alpha) * 100, 2) : "—";

  const tCrit = r.ok && alphaValido ? tCriticoMultiple(r, alpha) : NaN;
  const fCrit = r.ok && alphaValido ? fCriticoMultiple(r, alpha) : NaN;
  const seRechaza = r.ok && alphaValido && (r.F === Infinity || (Number.isFinite(r.F) && r.F > fCrit));
  const sigCoef = (j: number) => (alphaValido && r.ok && Number.isFinite(r.p[j]) ? r.p[j] < alpha : null);
  const aportan = r.ok ? nombresX.filter((_, j) => sigCoef(j + 1) === true) : [];
  const noAportan = r.ok ? nombresX.filter((_, j) => sigCoef(j + 1) === false) : [];

  // Palabras del enunciado para redactar las conclusiones.
  const nxs = nombresX.map(enOracion);
  const ny = enOracion(nombreY.trim() || "y");
  const uy = unidadY.trim();

  const preds = predsCampo.map(p => {
    const v = p.xs.map(leerNumero);
    return { id: p.id, pred: r.ok && v.length === k && v.every(Number.isFinite) ? predecirMultiple(r, v, tCrit) : null };
  });
  const predSel = preds.find(p => p.id === predActiva) ?? preds[0];

  const iSel = seleccion === null ? -1 : validas.findIndex(v => v.id === seleccion);
  const filaSel = iSel >= 0 && r.ok ? r.filas[iSel] : null;
  const alternar = (id: number) => setSeleccion(s => (s === id ? null : id));
  const alClicPunto = (ev: Readonly<PlotMouseEvent>) => {
    const id = ev.points?.[0]?.customdata;
    if (typeof id === "number") alternar(id);
  };

  const pctExplicado = r.ok && Number.isFinite(r.R2) ? r.R2 * 100 : NaN;
  const modo3D = k === 2 && vistaModelo === "plano";
  // En pantallas angostas la cámara del plano 3D se aleja para que no se recorte.
  const angosto = useSyncExternalStore(suscribirAngosto, esAngosto, () => false);
  const ids = validas.map(v => v.id);

  // ── Gráfica principal ───────────────────────────────
  const graficaModelo = ((): { data: Data[]; layout: Partial<Layout> } => {
    if (!r.ok) return { data: [], layout: { ...darkLayout } };
    const marcador3D = {
      size: ids.map(id => (id === seleccion ? 10 : 6.5)),
      color: ids.map(id => (id === seleccion ? C_SELECCION : C_PUNTO)),
      line: { color: "#0a0a0f", width: 0.5 },
    };

    if (modo3D) {
      // El plano se dibuja solo sobre el rango de los datos, como la recta en la regresión simple.
      const malla = (j: number) => Array.from({ length: 11 }, (_, i) => r.minX[j] + ((r.maxX[j] - r.minX[j]) * i) / 10);
      const a = malla(0), b = malla(1);
      const z = b.map(x2 => a.map(x1 => r.b[0] + r.b[1] * x1 + r.b[2] * x2));
      const t: Data[] = [{
        type: "surface", x: a, y: b, z, name: "Plano ajustado",
        showscale: false, opacity: 0.42, hoverinfo: "skip",
        colorscale: [[0, C_EXPLICADO], [1, C_EXPLICADO]],
        contours: {
          x: { show: true, color: "rgba(10,10,15,0.45)", width: 1 },
          y: { show: true, color: "rgba(10,10,15,0.45)", width: 1 },
        },
      } as Data];
      if (verResiduos) {
        const xs: (number | null)[] = [], ys: (number | null)[] = [], zs: (number | null)[] = [];
        r.filas.forEach(f => { xs.push(f.xs[0], f.xs[0], null); ys.push(f.xs[1], f.xs[1], null); zs.push(f.y, f.yGorro, null); });
        t.push({ type: "scatter3d", mode: "lines", x: xs, y: ys, z: zs, name: "Residuos", hoverinfo: "skip",
          line: { color: C_ERROR, width: 5 } } as Data);
      }
      t.push({
        type: "scatter3d", mode: "markers", name: "Datos",
        x: r.filas.map(f => f.xs[0]), y: r.filas.map(f => f.xs[1]), z: r.filas.map(f => f.y),
        customdata: ids, text: r.filas.map(f => f.etiqueta),
        hovertemplate: `<b>%{text}</b><br>${xNom(0)} = %{x}<br>${xNom(1)} = %{y}<br>y = %{z}<extra></extra>`,
        marker: marcador3D,
      } as Data);
      const validasPred = preds.flatMap(p => (p.pred ? [p.pred] : []));
      if (validasPred.length > 0) {
        t.push({
          type: "scatter3d", mode: "markers", name: validasPred.length > 1 ? "Predicciones" : "Predicción",
          x: validasPred.map(p => p.x0[0]), y: validasPred.map(p => p.x0[1]), z: validasPred.map(p => p.yGorro),
          hovertemplate: "Predicción<br>ŷ = %{z:.4f}<extra></extra>",
          marker: { symbol: "diamond", size: 7, color: C_SELECCION, line: { color: "#ffffff", width: 1 } },
        } as Data);
      }
      const eje = (titulo: string) => ({
        title: { text: titulo, font: { size: 11, color: "#a8a8b6" } },
        gridcolor: "#262632", zerolinecolor: "#2a2a36", showbackground: true,
        backgroundcolor: "rgba(20,20,29,0.55)", tickfont: { size: 10, color: "#8a8a98" },
      });
      return {
        data: t,
        layout: {
          ...darkLayout, height: angosto ? 380 : 460, autosize: true, uirevision: angosto ? "modelo-angosto" : "modelo",
          margin: { l: 0, r: 0, t: 0, b: 0 },
          showlegend: true,
          legend: { orientation: "h", x: 0, y: 0, font: { size: 11, color: "#8a8a98" } },
          scene: {
            xaxis: eje(`${xNom(0)} · ${nombresX[0]}`),
            yaxis: eje(`${xNom(1)} · ${nombresX[1]}`),
            zaxis: eje(`y · ${nombreY || "y"}`),
            camera: { eye: angosto ? { x: 1.75, y: -1.85, z: 1 } : { x: 1.3, y: -1.4, z: 0.7 } },
            aspectmode: "cube",
          },
        },
      };
    }

    // y observada contra ŷ: si el modelo fuera perfecto, todos los puntos caerían en la diagonal.
    const todos = [...r.filas.map(f => f.y), ...r.filas.map(f => f.yGorro)];
    const lo = Math.min(...todos), hi = Math.max(...todos), pad = (hi - lo) * 0.08 || 1;
    const t: Data[] = [{
      x: [lo - pad, hi + pad], y: [lo - pad, hi + pad], type: "scatter", mode: "lines",
      name: "y = ŷ (ajuste perfecto)", hoverinfo: "skip", line: { color: C_EXPLICADO, width: 2 },
    }];
    if (verResiduos) {
      const xs: (number | null)[] = [], ys: (number | null)[] = [];
      r.filas.forEach(f => { xs.push(f.yGorro, f.yGorro, null); ys.push(f.y, f.yGorro, null); });
      t.push({ x: xs, y: ys, type: "scatter", mode: "lines", name: "Residuos", hoverinfo: "skip",
        line: { color: C_ERROR, width: 1.5, dash: "dot" } });
    }
    t.push({
      x: r.filas.map(f => f.yGorro), y: r.filas.map(f => f.y), type: "scatter", mode: "markers", name: "Datos",
      customdata: ids, text: r.filas.map(f => f.etiqueta),
      hovertemplate: "<b>%{text}</b><br>ŷ = %{x:.4f}<br>y = %{y}<extra></extra>",
      marker: {
        size: ids.map(id => (id === seleccion ? 14 : 10)),
        color: ids.map(id => (id === seleccion ? C_SELECCION : C_PUNTO)),
        line: { color: "#0a0a0f", width: 1.5 },
      },
    });
    return {
      data: t,
      layout: {
        ...darkLayout, height: 420, autosize: true, hovermode: "closest",
        margin: { l: 60, r: 16, t: 10, b: 46 },
        showlegend: true,
        legend: { orientation: "h", x: 0, y: -0.16, font: { size: 11, color: "#8a8a98" } },
        xaxis: { ...darkLayout.xaxis, title: { text: "ŷ · valor estimado por el modelo" }, range: [lo - pad, hi + pad], zeroline: false },
        yaxis: { ...darkLayout.yaxis, title: { text: `y · ${nombreY || "observada"}` }, range: [lo - pad, hi + pad], zeroline: false },
      },
    };
  })();

  // ── Gráfica del visor de supuestos ──────────────────
  const graficaVista = ((): { data: Data[]; layout: Partial<Layout>; dato?: string } => {
    if (!r.ok || !diag) return { data: [], layout: { ...darkLayout } };
    const marcador = (color: string) => ({
      size: ids.map(id => (id === seleccion ? 13 : 9)),
      color: ids.map(id => (id === seleccion ? C_SELECCION : color)),
      line: { color: "#0a0a0f", width: 1.5 },
    });
    const base = { ...darkLayout, height: 320, autosize: true, showlegend: false, margin: { l: 60, r: 16, t: 10, b: 46 } };
    const lineaCero = {
      type: "line" as const, xref: "paper" as const, x0: 0, x1: 1, y0: 0, y1: 0,
      line: { color: C_EXPLICADO, width: 1.5 },
    };
    const sumaE = r.filas.reduce((s, f) => s + f.residuo, 0);
    const datoSuma = `Σ(yᵢ − ŷᵢ) = ${fmt(Math.abs(sumaE) < 1e-9 ? 0 : sumaE, 4)}: con mínimos cuadrados los residuos siempre suman cero.`;
    const dispersion = (x: number[], y: number[], ejeX: string, ejeY: string, hover: string) => ({
      data: [{
        x, y, customdata: ids, text: r.filas.map(f => f.etiqueta), type: "scatter" as const, mode: "markers" as const,
        hovertemplate: `<b>%{text}</b><br>${hover}<extra></extra>`, marker: marcador(C_ERROR),
      }],
      layout: {
        ...base, shapes: [lineaCero],
        xaxis: { ...darkLayout.xaxis, title: { text: ejeX }, zeroline: false },
        yaxis: { ...darkLayout.yaxis, title: { text: ejeY }, zeroline: false },
      },
    });

    switch (vista) {
      case "yhat-residuo":
        return {
          ...dispersion(r.filas.map(f => f.yGorro), r.filas.map(f => f.residuo), "ŷ (valor estimado)", "Residuo y − ŷ",
            "ŷ = %{x:.4f}<br>y − ŷ = %{y:.4f}"),
          dato: datoSuma,
        };
      case "x-residuo": {
        const j = Math.min(varResiduo, k - 1);
        return {
          ...dispersion(r.filas.map(f => f.xs[j]), r.filas.map(f => f.residuo), `${xNom(j)} · ${nombresX[j]}`, "Residuo y − ŷ",
            `${xNom(j)} = %{x}<br>y − ŷ = %{y:.4f}`),
          dato: datoSuma,
        };
      }
      case "yhat-estandar": {
        const e = diag.estandarizados;
        const lim = Math.max(2.6, ...e.map(v => Math.abs(v) + 0.3));
        const banda = (y: number) => ({
          type: "line" as const, xref: "paper" as const, x0: 0, x1: 1, y0: y, y1: y,
          line: { color: "rgba(237,237,240,0.35)", width: 1, dash: "dash" as const },
        });
        const g = dispersion(r.filas.map(f => f.yGorro), e, "ŷ (valor estimado)", "Residual estandarizado",
          "ŷ = %{x:.4f}<br>Residuo estándar = %{y:.4f}");
        return {
          data: g.data,
          layout: { ...g.layout, shapes: [lineaCero, banda(2), banda(-2)], yaxis: { ...g.layout.yaxis, range: [-lim, lim] } },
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
            { x: [lo, hi], y: [lo, hi], type: "scatter", mode: "lines", hoverinfo: "skip", line: { color: C_EXPLICADO, width: 1.5 } },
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

  // ── Tabla de ajuste ─────────────────────────────────
  const dY = r.ok ? decimalesOriginales(r.filas.map(f => f.y)) : 0;
  const columnasAjuste = r.ok ? [
    { math: "yᵢ", clase: nombreY || "y", v: r.filas.map(f => f.y), d: dY, pie: { k: "ȳ", v: r.mediaY } },
    { math: "ŷᵢ", clase: "pronóstico", v: r.filas.map(f => f.yGorro), tono: C_EXPLICADO },
    { math: "(ŷᵢ − ȳ)²", clase: "(ŷ − prom y)^2", v: r.filas.map(f => f.explicado2), tono: C_EXPLICADO, pie: { k: "SCR", v: r.SCR } },
    { math: "(yᵢ − ȳ)²", clase: "(Yi − prom y)^2", v: r.filas.map(f => f.total2), pie: { k: "STC", v: r.STC } },
    { math: "yᵢ − ŷᵢ", clase: "residuo", v: r.filas.map(f => f.residuo), tono: C_ERROR },
    { math: "(yᵢ − ŷᵢ)²", clase: "(y − ŷ)^2", v: r.filas.map(f => f.residuo2), tono: C_ERROR, pie: { k: "SCE", v: r.SCE } },
  ].map(c => ({ ...c, d: "d" in c && c.d !== undefined ? c.d : decimalesPara(c.v), dPie: decimalesPara(c.v) })) : [];

  // Encabezados de las matrices
  const encX = ["1", ...vars.map((_, j) => xNom(j))];
  const etiquetasB = ["b₀", ...vars.map((_, j) => `b${SUB[j]}`)];

  // XᵀX y Xᵀy escritas con sumatorias, para ligarlas con lo que se ve en clase.
  const xtxSimbolica = (() => {
    const s = (i: number, j: number) => {
      if (i === 0 && j === 0) return "n";
      if (i === 0 || j === 0) return `\\sum x_{${Math.max(i, j)}}`;
      if (i === j) return `\\sum x_{${i}}^2`;
      return `\\sum x_{${Math.min(i, j)}}x_{${Math.max(i, j)}}`;
    };
    const filasTex = Array.from({ length: k + 1 }, (_, i) => Array.from({ length: k + 1 }, (_, j) => s(i, j)).join(" & "));
    return `X^{T}X = \\def\\arraystretch{1.45}\\begin{bmatrix} ${filasTex.join(" \\\\ ")} \\end{bmatrix}`;
  })();
  const xtySimbolica = `X^{T}\\mathbf{y} = \\def\\arraystretch{1.45}\\begin{bmatrix} ${["\\sum y", ...vars.map((_, j) => `\\sum x_{${j + 1}}y`)].join(" \\\\ ")} \\end{bmatrix}`;
  const ecuacionesNormales = r.ok
    ? `\\begin{aligned} ${r.XtX.map((fila, i) =>
        fila.map((v, j) => `${j === 0 ? (v < 0 ? "-" : "") : v < 0 ? " - " : " + "}${fmt(Math.abs(v))}\\,b_{${j}}`).join("")
        + ` &= ${fmt(r.Xty[i][0])}`).join(" \\\\ ")} \\end{aligned}`
    : "";

  const coefNombre = (j: number) => (j === 0 ? "b₀ · intercepción" : `b${SUB[j - 1]} · ${nombresX[j - 1]}`);
  const jDet = Math.min(coefDetalle, k);
  const maxVif = r.ok && k >= 2 ? Math.max(...r.vif) : NaN;
  const maxCorr = r.ok && k >= 2
    ? Math.max(...r.correlacionesX.flatMap((fila, i) => fila.filter((_, j) => j > i).map(Math.abs)))
    : NaN;
  const nivelColinealidad = !Number.isFinite(maxVif) ? (r.ok && k >= 2 ? "grave" : "nada")
    : maxVif >= 10 ? "grave" : maxVif >= 5 || maxCorr >= 0.7 ? "moderada" : "nada";

  return (
    <div className="space-y-12">
      <header className="flex flex-col gap-3 max-w-2xl">
        <span className="eyebrow eyebrow--accent">07 · Regresión lineal múltiple</span>
        <h1 className="h-page">Regresión lineal múltiple</h1>
        <p className="text-[14.5px] text-[var(--muted)] leading-relaxed">
          Lo mismo que la regresión simple, pero con <span className="text-white">varias variables x a la vez</span>.
          Con dos variables, en lugar de una recta se ajusta un <span className="text-white">plano</span>; con más,
          un hiperplano que ya no se puede dibujar. El criterio no cambia: los coeficientes son los que hacen más
          pequeña la suma de los errores al cuadrado.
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
              <RotateCcw className="h-[13px] w-[13px]" /> Ejemplo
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
              Selecciona en Excel todas las columnas (con sus encabezados si los tienen), cópialas y pégalas
              aquí. Si un encabezado termina en <span className="num text-white">y</span> o{" "}
              <span className="num text-white">x1</span>, <span className="num text-white">x2</span>…, cada
              columna se acomoda sola; si no, elige abajo cuál es <span className="num text-white">y</span>.
            </p>
            <Textarea
              rows={5}
              value={textoPegado}
              onChange={e => setTextoPegado(e.target.value)}
              placeholder={"Distancia, x1\tEntregas, x2\tTiempo, y\n100\t4\t9.3\n50\t3\t4.8\n…"}
              className="text-[12.5px]"
            />
            {tabla && (
              <div className="space-y-2">
                <div className="label">Papel de cada columna · {tabla.filas.length} renglones reconocidos</div>
                <div className="flex flex-wrap gap-2">
                  {roles.map((rol, c) => (
                    <div key={c} className="flex flex-col gap-1.5 rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--surface-2)]/40 px-2.5 py-2 min-w-0">
                      <span className="text-[12px] text-white truncate max-w-[180px]" title={nombreColumna(c)}>{nombreColumna(c)}</span>
                      <Segmentos
                        etiqueta={`Papel de ${nombreColumna(c)}`}
                        valor={rol}
                        onCambio={v => cambiarRol(c, v)}
                        opciones={[{ id: "y", t: "y" }, { id: "x", t: "x" }, { id: "omitir", t: "omitir" }]}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <div className="text-[12px] text-[var(--muted-2)] min-w-0">
                {!textoPegado.trim() ? "" : !tabla ? (
                  "No se reconocen datos: hacen falta al menos dos columnas con números."
                ) : colY < 0 ? (
                  <span className="text-[#fcd34d]">Marca una columna como y.</span>
                ) : colsX.length === 0 ? (
                  <span className="text-[#fcd34d]">Marca al menos una columna como x.</span>
                ) : colsX.length > MAX_X ? (
                  <span className="text-[#fcd34d]">Caben hasta {MAX_X} variables x: omite las que sobran.</span>
                ) : (
                  <span className="num">y + {colsX.length} {colsX.length === 1 ? "variable x" : "variables x"}</span>
                )}
              </div>
              <button
                onClick={aplicarPegado}
                disabled={!pegadoValido}
                className={cn(botonPrimario, "disabled:opacity-40 disabled:cursor-not-allowed shrink-0")}
              >
                Reemplazar datos
              </button>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
          {/* Tabla editable */}
          <Card pad="sm" className="lg:col-span-3">
            <div className="max-h-[430px] overflow-auto -mx-1 px-1">
              <table className="w-full text-[13px] border-collapse">
                <thead className="sticky top-0 bg-[var(--surface)] z-10">
                  <tr className="text-left">
                    <th className="label font-medium pb-2 pr-2 w-7">#</th>
                    <th className="label font-medium pb-2 pr-2 min-w-[92px]">Etiqueta</th>
                    {vars.map((v, j) => (
                      <th key={v.id} className="label font-medium pb-2 pr-2 min-w-[64px]">
                        <span className="num text-white normal-case">{xNom(j)}</span>
                      </th>
                    ))}
                    <th className="label font-medium pb-2 pr-2 min-w-[64px]">
                      <span className="num text-white normal-case">y</span>
                    </th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f, i) => {
                    const yMal = f.y.trim() !== "" && !Number.isFinite(leerNumero(f.y));
                    return (
                      <tr key={f.id} className={cn(seleccion === f.id && "bg-[var(--accent)]/[.07]")}>
                        <td className="num text-[11.5px] text-[var(--muted-2)] py-1 pr-2">{i + 1}</td>
                        <td className="py-1 pr-2">
                          <Input value={f.etiqueta} onChange={e => editar(f.id, { etiqueta: e.target.value })}
                            placeholder={`Dato ${i + 1}`} aria-label={`Etiqueta del dato ${i + 1}`}
                            className="h-8 text-[12.5px] font-sans" />
                        </td>
                        {vars.map((v, j) => {
                          const mal = (f.xs[j] ?? "").trim() !== "" && !Number.isFinite(leerNumero(f.xs[j]));
                          return (
                            <td key={v.id} className="py-1 pr-2">
                              <Input value={f.xs[j] ?? ""} onChange={e => editarX(f.id, j, e.target.value)} inputMode="decimal"
                                aria-label={`${xNom(j)} del dato ${i + 1}`} aria-invalid={mal}
                                className={cn("h-8 text-[12.5px] px-2", mal && "border-[#ef4444]/60")} />
                            </td>
                          );
                        })}
                        <td className="py-1 pr-2">
                          <Input value={f.y} onChange={e => editar(f.id, { y: e.target.value })} inputMode="decimal"
                            aria-label={`y del dato ${i + 1}`} aria-invalid={yMal}
                            className={cn("h-8 text-[12.5px] px-2", yMal && "border-[#ef4444]/60")} />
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
                n = {validas.length} datos completos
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
                Nombre y unidad de cada una. La unidad de las x va en singular (milla, año) y la de y en plural
                (horas, dólares).
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-[12px] text-[var(--muted)]">
                <span className="num text-white">y</span> · dependiente (la que se predice)
              </div>
              <div className="grid grid-cols-[1fr_34%] gap-2">
                <Input value={nombreY} onChange={e => setNombreY(e.target.value)} placeholder="Tiempo de recorrido"
                  aria-label="Nombre de la variable y" className="text-[13px] font-sans" />
                <Input value={unidadY} onChange={e => setUnidadY(e.target.value)} placeholder="horas"
                  aria-label="Unidad de y en plural" className="text-[13px] font-sans" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[12px] text-[var(--muted)]">
                Independientes (las que explican) · {k} de {MAX_X}
              </div>
              {vars.map((v, j) => (
                <div key={v.id} className="grid grid-cols-[22px_1fr_34%_28px] gap-2 items-center">
                  <span className="num text-[13px] text-white">{xNom(j)}</span>
                  <Input value={v.nombre} onChange={e => editarVar(j, { nombre: e.target.value })} placeholder={`Variable ${j + 1}`}
                    aria-label={`Nombre de la variable ${xNom(j)}`} className="text-[13px] font-sans" />
                  <Input value={v.unidad} onChange={e => editarVar(j, { unidad: e.target.value })} placeholder="unidad"
                    aria-label={`Unidad de ${xNom(j)} en singular`} className="text-[13px] font-sans" />
                  <button
                    onClick={() => quitarVariable(j)}
                    disabled={k <= 1}
                    aria-label={`Quitar la variable ${xNom(j)}`}
                    className="h-8 w-7 grid place-items-center rounded-[var(--r-sm)] text-[var(--muted-2)] hover:text-[#ef4444] hover:bg-white/[.04] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <X className="h-[14px] w-[14px]" />
                  </button>
                </div>
              ))}
              <button onClick={agregarVariable} disabled={k >= MAX_X}
                className={cn(botonSecundario, "w-full justify-center disabled:opacity-40 disabled:cursor-not-allowed")}>
                <Plus className="h-[13px] w-[13px]" /> Agregar variable x
              </button>
            </div>

            <div className="pt-3.5 border-t border-[var(--border)]">
              <SelectorAlpha alphaRaw={alphaRaw} setAlphaRaw={setAlphaRaw} />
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
          <BarraCapitulos capitulos={CAPITULOS} actual={capitulo} onCambio={irA} />

          {/* ════════════ I · EL MODELO ════════════ */}
          {capitulo === "modelo" && (
          <Capitulo id="modelo">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
              <Card pad="md" className="lg:col-span-2">
                <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
                  <div>
                    <CardTitle>{modo3D ? "Plano de regresión" : "Observado contra estimado"}</CardTitle>
                    <p className="text-[12.5px] text-[var(--muted)] mt-1">
                      {modo3D
                        ? "Arrastra para girarlo. Cada línea ámbar es el residuo: la distancia vertical del dato al plano."
                        : k === 2
                          ? "Cada dato contra lo que el modelo estima para él. Entre más cerca de la diagonal, mejor ajuste."
                          : `Con ${k} ${k === 1 ? "variable" : "variables"} x no hay plano que dibujar: se compara cada dato contra lo que el modelo estima para él.`}
                    </p>
                  </div>
                  <div className="flex gap-1.5 flex-wrap items-center">
                    {k === 2 && (
                      <Segmentos
                        etiqueta="Tipo de gráfica"
                        valor={vistaModelo}
                        onCambio={setVistaModelo}
                        opciones={[{ id: "plano", t: "Plano 3D" }, { id: "ajuste", t: "y contra ŷ" }]}
                      />
                    )}
                    <Chip activo={verResiduos} onClick={() => setVerResiduos(v => !v)} color={C_ERROR}>
                      Residuos
                    </Chip>
                  </div>
                </div>
                <PlotClient
                  data={graficaModelo.data}
                  onClick={alClicPunto}
                  layout={graficaModelo.layout}
                  config={{ displayModeBar: false, responsive: true }}
                  useResizeHandler
                  style={{ width: "100%" }}
                />
              </Card>

              {/* Panel lateral: ecuación + punto seleccionado */}
              <div className="flex flex-col gap-5">
                <Card tone="elevated" pad="md">
                  <div className="label">Ecuación de regresión estimada</div>
                  <div className="num text-white font-semibold text-[19px] leading-snug mt-2.5 break-words">
                    {ecuacionMultiple(r.b, 4)}
                  </div>
                  <dl className="mt-3 space-y-1 text-[12px]">
                    {vars.map((_, j) => (
                      <div key={j} className="flex gap-2">
                        <dt className="num text-white w-5 shrink-0">{xNom(j)}</dt>
                        <dd className="text-[var(--muted)] truncate" title={nombresX[j]}>{nombresX[j]}</dd>
                      </div>
                    ))}
                    <div className="flex gap-2">
                      <dt className="num text-white w-5 shrink-0">ŷ</dt>
                      <dd className="text-[var(--muted)] truncate">{nombreY || "y"} estimado</dd>
                    </div>
                  </dl>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Stat label="R²" value={fmt(r.R2, 4)} size="sm" accent />
                    <Stat label="R² ajustado" value={fmt(r.R2Ajustado, 4)} size="sm" />
                  </div>
                </Card>

                <Card pad="md" className="flex-1">
                  {filaSel ? (
                    <div className="space-y-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="label">Dato seleccionado</div>
                          <div className="text-[15px] font-semibold text-white mt-1">{filaSel.etiqueta}</div>
                          <div className="num text-[12px] text-[var(--muted)] mt-0.5 break-words">
                            {filaSel.xs.map((x, j) => `${xNom(j)} = ${fmt(x)}`).join(" · ")} · y = {fmt(filaSel.y)} · ŷ = {fmt(filaSel.yGorro, 2)}
                          </div>
                        </div>
                        <button onClick={() => setSeleccion(null)} aria-label="Quitar selección"
                          className="h-7 w-7 shrink-0 grid place-items-center rounded-[6px] text-[var(--muted-2)] hover:text-white hover:bg-white/[.04]">
                          <X className="h-[14px] w-[14px]" />
                        </button>
                      </div>
                      <div className="space-y-2 text-[12.5px]">
                        {[
                          { c: "rgba(237,237,240,0.55)", t: "Total", f: "y − ȳ", v: filaSel.y - r.mediaY },
                          { c: C_EXPLICADO, t: "Explicado por el modelo", f: "ŷ − ȳ", v: filaSel.yGorro - r.mediaY },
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
                      <p className="text-[12px] text-[var(--muted)] leading-relaxed border-t border-[var(--border)] pt-3">
                        Igual que en la regresión simple: sumando los cuadrados sobre todos los datos,{" "}
                        <span className="text-white">STC = SCR + SCE</span>.
                      </p>
                    </div>
                  ) : (
                    <div className="h-full flex flex-col justify-center gap-2.5">
                      <div className="label">Un dato a la vez</div>
                      <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
                        Toca un punto de la gráfica o una fila de una tabla para ver cuánto de su valor explica el
                        modelo y cuánto queda como error.
                      </p>
                    </div>
                  )}
                </Card>
              </div>
            </div>

            {/* Lectura + predicción */}
            <div className={cn("grid grid-cols-1 gap-5", k <= 2 && "lg:grid-cols-5")}>
              <Card pad="md" className={cn(k <= 2 && "lg:col-span-3")}>
                <CardHeader>
                  <CardTitle>Lectura del modelo</CardTitle>
                  <CardDescription>Las respuestas que suele pedir el enunciado, redactadas con tus datos.</CardDescription>
                </CardHeader>
                <ol className="space-y-4 text-[13.5px] leading-relaxed">
                  {vars.map((v, j) => {
                    const bj = r.b[j + 1];
                    const otras = nxs.filter((_, jj) => jj !== j);
                    return (
                      <li key={v.id} className="flex gap-3">
                        <span className="step-num shrink-0">{j + 1}</span>
                        <div className="min-w-0">
                          <div className="label mb-1">b{SUB[j]} = {fmt(bj, 4)} · {nombresX[j]}</div>
                          <p className="text-white">
                            Por cada {v.unidad.trim() || "unidad"} adicional de {nxs[j]}, el valor estimado de {ny}{" "}
                            {bj >= 0 ? "aumenta" : "disminuye"} en{" "}
                            <span className="font-semibold num">{fmt(Math.abs(bj), 4)}{uy ? ` ${uy}` : ""}</span>
                            {otras.length > 0 && (
                              <>
                                ,{" "}
                                <span className="font-semibold underline decoration-[var(--accent)]/70 underline-offset-4">
                                  manteniendo {otras.length === 1 ? "constante" : "constantes"}
                                </span>{" "}
                                {listaConY(otras)}
                              </>
                            )}
                            .
                          </p>
                        </div>
                      </li>
                    );
                  })}
                  <li className="flex gap-3">
                    <span className="step-num shrink-0">{k + 1}</span>
                    <div className="min-w-0">
                      <div className="label mb-1">b₀ = {fmt(r.b[0], 4)} · intercepción</div>
                      <p className="text-white">
                        Es el valor estimado de {ny} cuando {k === 1 ? `${nxs[0]} vale` : "todas las variables x valen"} 0.
                        {r.minX.some((m, j) => m > 0 || r.maxX[j] < 0) && (
                          <span className="text-[var(--muted)]">
                            {" "}Como ese caso queda fuera de los datos observados, aquí b₀ no tiene una
                            interpretación práctica: solo fija la altura del {k === 2 ? "plano" : "modelo"}.
                          </span>
                        )}
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="step-num shrink-0">{k + 2}</span>
                    <div className="min-w-0">
                      <div className="label mb-1">Bondad del ajuste</div>
                      <p className="text-white">
                        El <span className="num font-semibold">{fmt(pctExplicado, 2)}%</span> de la variación de {ny} se
                        explica con {k === 1 ? nxs[0] : `las ${k} variables juntas`} (R² = {fmt(r.R2, 4)}).
                        <span className="text-[var(--muted)]"> Descontando el número de variables, R² ajustado = {fmt(r.R2Ajustado, 4)}.</span>
                      </p>
                    </div>
                  </li>
                  {alphaValido && (
                    <li className="flex gap-3">
                      <span className="step-num shrink-0">{k + 3}</span>
                      <div className="min-w-0">
                        <div className="label mb-1">¿Sirve el modelo?</div>
                        <p className="text-white">
                          {seRechaza ? (
                            <>
                              Sí: con α = {alphaTxt} el modelo en conjunto es significativo ({pTxt(r.valorP)}).
                              {aportan.length > 0 && <> Aporta{aportan.length > 1 ? "n" : ""}: {listaConY(aportan.map(enOracion))}.</>}
                              {noAportan.length > 0 && (
                                <span className="text-[var(--muted)]"> No aporta{noAportan.length > 1 ? "n" : ""} por sí sola{noAportan.length > 1 ? "s" : ""}: {listaConY(noAportan.map(enOracion))}.</span>
                              )}
                            </>
                          ) : (
                            <>No: con α = {alphaTxt} no hay evidencia de que las variables x expliquen {ny} ({pTxt(r.valorP)}).</>
                          )}{" "}
                          <button onClick={() => irA("inferencia")} className="text-[var(--accent)] hover:underline underline-offset-4">
                            Ver la inferencia
                          </button>
                        </p>
                      </div>
                    </li>
                  )}
                </ol>
              </Card>

              <Card tone="elevated" pad="md" className={cn(k <= 2 && "lg:col-span-2")}>
                <div className="label mb-2">Predicción</div>
                <div className="overflow-x-auto -mx-1 px-1">
                  <table className="w-full text-[12.5px] border-collapse">
                    <thead>
                      <tr className="text-left">
                        {vars.map((_, j) => (
                          <th key={j} className="pb-1.5 pr-2 font-medium">
                            <span className="num text-white text-[12px]">{xNom(j)}</span>
                          </th>
                        ))}
                        <th className="pb-1.5 pr-2 text-right label font-medium">ŷ</th>
                        <th className="w-7" />
                      </tr>
                    </thead>
                    <tbody>
                      {predsCampo.map((p, i) => {
                        const res = preds[i].pred;
                        const activa = p.id === predSel?.id;
                        return (
                          <tr key={p.id} onClick={() => setPredActiva(p.id)}
                            className={cn("cursor-pointer", activa && preds.length > 1 && "bg-[var(--accent)]/[.08]")}>
                            {vars.map((_, j) => (
                              <td key={j} className="py-1 pr-2">
                                <Input value={p.xs[j] ?? ""} inputMode="decimal"
                                  onFocus={() => setPredActiva(p.id)}
                                  onChange={e => setPredsCampo(ps => ps.map(q => (q.id === p.id ? { ...q, xs: q.xs.map((x, jj) => (jj === j ? e.target.value : x)) } : q)))}
                                  aria-label={`${xNom(j)} de la predicción ${i + 1}`}
                                  className="h-8 text-[12.5px] px-2 min-w-[56px]" />
                              </td>
                            ))}
                            <td className="num py-1 pr-2 text-right text-white font-semibold whitespace-nowrap">
                              {res ? fmt(res.yGorro, 2) : "—"}
                              {res && (res.fueraDeRango.length > 0 || res.extrapolacionOculta) && (
                                <span className="ml-1 text-[#fcd34d]" title="Fuera de los datos observados: es extrapolar">*</span>
                              )}
                            </td>
                            <td className="py-1">
                              <button
                                onClick={e => { e.stopPropagation(); setPredsCampo(ps => ps.filter(q => q.id !== p.id)); }}
                                disabled={predsCampo.length <= 1}
                                aria-label={`Quitar la predicción ${i + 1}`}
                                className="h-8 w-7 grid place-items-center rounded-[var(--r-sm)] text-[var(--muted-2)] hover:text-[#ef4444] hover:bg-white/[.04] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                              >
                                <X className="h-[13px] w-[13px]" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <button
                  onClick={() => {
                    const id = nuevoId(predsCampo);
                    setPredsCampo(ps => [...ps, { id, xs: vars.map(() => "") }]);
                    setPredActiva(id);
                  }}
                  className={cn(botonSecundario, "mt-2")}
                >
                  <Plus className="h-[13px] w-[13px]" /> Otra predicción
                </button>

                {predSel?.pred ? (() => {
                  const p = predSel.pred;
                  return (
                    <div className="mt-4 pt-4 border-t border-[var(--border)]">
                      <div className="num font-semibold text-white text-[32px] leading-none">ŷ = {fmt(p.yGorro, 2)}</div>
                      <div className="num text-[12px] text-[var(--muted)] mt-2 break-words">
                        {fmt(r.b[0], 4)}{r.b.slice(1).map((bj, j) => ` ${bj < 0 ? "−" : "+"} ${fmt(Math.abs(bj), 4)}(${fmt(p.x0[j])})`).join("")} = {fmt(p.yGorro, 4)}
                      </div>
                      <p className="text-[13px] text-white leading-relaxed mt-3">
                        Con {listaConY(p.x0.map((x, j) => `${nxs[j]} = ${fmt(x)}`))}, el valor estimado de {ny} es{" "}
                        <span className="num font-semibold">{fmt(p.yGorro, 2)}{uy ? ` ${uy}` : ""}</span>.
                      </p>
                      {p.fueraDeRango.length > 0 && (
                        <p className="mt-3 rounded-[var(--r-sm)] border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3 py-2 text-[12px] text-[#fcd34d] leading-relaxed">
                          {listaConY(p.fueraDeRango.map(j => `${xNom(j)} (${fmt(r.minX[j])} a ${fmt(r.maxX[j])})`))}{" "}
                          {p.fueraDeRango.length > 1 ? "quedan" : "queda"} fuera del rango observado. Esto es extrapolar.
                        </p>
                      )}
                      {p.extrapolacionOculta && (
                        <p className="mt-3 rounded-[var(--r-sm)] border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3 py-2 text-[12px] text-[#fcd34d] leading-relaxed">
                          Cada valor está dentro de su rango, pero <span className="font-semibold">esa combinación</span> no
                          se parece a ningún dato observado (h = {fmt(p.h, 4)} es mayor que la de todos los datos,{" "}
                          {fmt(r.palancaMax, 4)}). Es una extrapolación oculta: tómala con cuidado.
                        </p>
                      )}
                      <div className="mt-4 space-y-3 text-[12.5px]">
                        <div>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[var(--muted)]">Intervalo de confianza {confianzaPct}%</span>
                            <span className="num text-white">[{fmt(p.confianza[0], 2)}, {fmt(p.confianza[1], 2)}]</span>
                          </div>
                          <p className="text-[11.5px] text-[var(--muted-2)] mt-0.5">Para el <em>promedio</em> de {ny} de todos los casos con esos valores.</p>
                        </div>
                        <div>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[var(--muted)]">Intervalo de predicción {confianzaPct}%</span>
                            <span className="num text-white">[{fmt(p.prediccion[0], 2)}, {fmt(p.prediccion[1], 2)}]</span>
                          </div>
                          <p className="text-[11.5px] text-[var(--muted-2)] mt-0.5">Para <em>un</em> caso individual. Es más ancho porque cada caso varía por su cuenta.</p>
                        </div>
                        <p className="num text-[11.5px] text-[var(--muted-2)] pt-1">
                          h = x₀ᵀ(XᵀX)⁻¹x₀ = {fmt(p.h, 4)} · ee = s√h = {fmt(p.eeMedia, 4)} · s√(1 + h) = {fmt(p.eePrediccion, 4)}
                        </p>
                      </div>
                    </div>
                  );
                })() : (
                  <p className="mt-3 text-[12.5px] text-[var(--muted)]">Escribe un valor para cada x para estimar y.</p>
                )}
              </Card>
            </div>
          </Capitulo>
          )}

          {/* ════════════ II · EL CÁLCULO ════════════ */}
          {capitulo === "calculo" && (
          <Capitulo id="calculo">
            <Encabezado
              eyebrow="Desarrollo con matrices"
              titulo="Mínimos cuadrados en forma de matriz"
              nota="Así lo presenta el libro: todo el cálculo se reduce a una fórmula. Debajo de cada paso está la función de Excel que lo hace."
            />
            <Card pad="lg">
              <ol className="space-y-8 text-[13.5px]">
                <Paso n={1} titulo="Planteamiento">
                  <BlockMath math={`\\mathbf{y} = X\\mathbf{b} + \\mathbf{e} \\qquad\\Longrightarrow\\qquad \\mathbf{b} = (X^{T}X)^{-1}X^{T}\\mathbf{y}`} />
                  <p className="text-[var(--muted)] leading-relaxed mt-1 mb-4">
                    <span className="text-white">X</span> lleva una columna de unos, que acompaña a b₀, y una columna
                    por cada variable. <span className="text-white">y</span> es la columna de la variable dependiente.
                  </p>
                  <div className="flex flex-wrap items-start gap-6">
                    <MatrizVista nombre={<InlineMath math="X" />} valores={r.X} encabezados={encX}
                      decimales={decimalesOriginales(r.X.flat())} />
                    <MatrizVista nombre={<InlineMath math="\mathbf{y}" />} valores={r.filas.map(f => [f.y])} encabezados={["y"]}
                      decimales={dY} />
                  </div>
                </Paso>

                <Paso n={2} titulo="Producto XᵀX">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="overflow-x-auto max-w-full"><BlockMath math={`${xtxSimbolica} =`} /></div>
                    <MatrizVista nombre={<InlineMath math="X^{T}X" />} valores={r.XtX} encabezados={encX} />
                  </div>
                  <p className="text-[var(--muted)] leading-relaxed mt-2">
                    Cada elemento es una suma: arriba a la izquierda está n = {r.n}, en la primera fila las sumas de
                    cada x y en la diagonal las sumas de sus cuadrados.
                  </p>
                  <EnExcel>=MMULT(TRANSPONER(X), X)</EnExcel>
                </Paso>

                <Paso n={3} titulo="Producto Xᵀy">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <BlockMath math={`${xtySimbolica} =`} />
                    <MatrizVista nombre={<InlineMath math="X^{T}\mathbf{y}" />} valores={r.Xty} etiquetasFila={["Σy", ...vars.map((_, j) => `Σ${xNom(j)}y`)]} />
                  </div>
                  <EnExcel>=MMULT(TRANSPONER(X), y)</EnExcel>
                </Paso>

                <Paso n={4} titulo="Ecuaciones normales">
                  <p className="text-[var(--muted)] leading-relaxed">
                    Escribir <InlineMath math="X^{T}X\,\mathbf{b} = X^{T}\mathbf{y}" /> renglón por renglón da un
                    sistema de {k + 1} ecuaciones con {k + 1} incógnitas. Resolverlo a mano da exactamente lo mismo que
                    usar la inversa; con matrices es más directo.
                  </p>
                  <div className="overflow-x-auto max-w-full"><BlockMath math={ecuacionesNormales} /></div>
                </Paso>

                <Paso n={5} titulo="Inversa (XᵀX)⁻¹">
                  <MatrizVista nombre={<InlineMath math="(X^{T}X)^{-1}" />} valores={r.inversa} encabezados={encX} />
                  <p className="text-[var(--muted)] leading-relaxed mt-3">
                    Se obtiene por Gauss-Jordan. Guarda bien esta matriz: los números de su diagonal{" "}
                    <span className="num text-white">{r.inversa.map((_, j) => `c${["₀", ...SUB][j]}${["₀", ...SUB][j]}`).join(", ")}</span>{" "}
                    dan después el error típico de cada coeficiente.
                  </p>
                  <EnExcel>=MINVERSA(XᵀX)</EnExcel>
                </Paso>

                <Paso n={6} titulo="Coeficientes b = (XᵀX)⁻¹Xᵀy">
                  <div className="flex flex-wrap items-center gap-3">
                    <MatrizVista nombre={<InlineMath math="(X^{T}X)^{-1}" />} valores={r.inversa} />
                    <Operador>·</Operador>
                    <MatrizVista nombre={<InlineMath math="X^{T}\mathbf{y}" />} valores={r.Xty} />
                    <Operador>=</Operador>
                    <MatrizVista nombre={<InlineMath math="\mathbf{b}" />} valores={r.b.map(v => [v])} etiquetasFila={etiquetasB}
                      decimales={4} tono="#ffffff" />
                  </div>
                  <div className="mt-4 overflow-x-auto max-w-full">
                    <BlockMath math={ecuacionMultipleTex(r.b, 4)} />
                  </div>
                  <EnExcel>=MMULT(MINVERSA(XᵀX), Xᵀy)</EnExcel>
                </Paso>
              </ol>
            </Card>

            <Encabezado
              eyebrow="Tabla de ajuste"
              titulo="Valores estimados y sumas de cuadrados"
              nota="Con la ecuación se calcula ŷ para cada dato. De aquí salen STC, SCR y SCE, igual que en la regresión simple."
            />
            <Card pad="sm">
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px] border-collapse whitespace-nowrap">
                  <thead>
                    <tr>
                      <th className="sticky left-0 bg-[var(--surface)] z-10 text-left label font-medium px-3 pb-2.5 align-bottom">Etiqueta</th>
                      {columnasAjuste.map((c, j) => (
                        <th key={j} className="text-right px-2 pb-2.5 align-bottom">
                          <div className="num text-[12.5px] font-medium" style={{ color: c.tono ?? "#f4f4f7" }}>{c.math}</div>
                          <div title={c.clase} className="text-[10.5px] font-normal text-[var(--muted-2)] mt-0.5 max-w-[110px] ml-auto truncate">{c.clase}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.filas.map((f, i) => {
                      const id = validas[i].id;
                      const activa = id === seleccion;
                      return (
                        <tr key={id} tabIndex={0} onClick={() => alternar(id)}
                          onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternar(id); } }}
                          aria-selected={activa}
                          className={cn(
                            "border-t border-[var(--border)] cursor-pointer transition-colors outline-none focus-visible:bg-white/[.04]",
                            activa ? "bg-[var(--accent)]/[.10]" : "hover:bg-white/[.025]",
                          )}>
                          <td className={cn("sticky left-0 z-10 px-3 py-2 text-left",
                            activa ? "bg-[#17142a] text-white" : "bg-[var(--surface)] text-[var(--muted)]")}>
                            {activa && <span className="inline-block h-1.5 w-1.5 rounded-full mr-2 align-middle" style={{ background: C_SELECCION }} />}
                            {f.etiqueta}
                          </td>
                          {columnasAjuste.map((c, j) => (
                            <td key={j} className="num text-right px-2 py-2" style={{ color: c.tono ?? (activa ? "#ffffff" : "#d4d4dc") }}>
                              {fmtTabla(c.v[i], c.d)}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-[var(--border-strong)]">
                      <td className="sticky left-0 bg-[var(--surface)] z-10 px-3 pt-3 pb-1 text-left text-[12px] font-medium text-white">Promedio / suma</td>
                      {columnasAjuste.map((c, j) => (
                        <td key={j} className="num text-right px-2 pt-3 pb-1">
                          {c.pie && (
                            <>
                              <div className="text-[10.5px] text-[var(--muted-2)]">{c.pie.k}</div>
                              <div className="font-semibold" style={{ color: c.tono ?? "#ffffff" }}>{fmtTabla(c.pie.v, c.dPie)}</div>
                            </>
                          )}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div className="mt-3 pt-3 border-t border-[var(--border)] grid grid-cols-1 md:grid-cols-3 gap-3 text-[12.5px]">
                <p className="text-[var(--muted)]"><span className="text-white">STC</span> = {fmtTabla(r.STC, 4)}: cuánto varía {ny} en total.</p>
                <p className="text-[var(--muted)]"><span style={{ color: C_EXPLICADO }}>SCR</span> = {fmtTabla(r.SCR, 4)}: lo que explica el modelo.</p>
                <p className="text-[var(--muted)]"><span style={{ color: C_ERROR }}>SCE</span> = {fmtTabla(r.SCE, 4)}: lo que queda como error.</p>
              </div>
              <p className="mt-2 text-[12px] text-[var(--muted-2)]">
                Verificación: <span className="num text-[var(--muted)]">{fmtTabla(r.SCR, 4)} + {fmtTabla(r.SCE, 4)} = {fmtTabla(r.SCR + r.SCE, 4)}</span>, igual a STC.
                Haz clic en una fila para marcar ese dato en las gráficas.
              </p>
            </Card>
          </Capitulo>
          )}

          {/* ════════════ III · LA INFERENCIA ════════════ */}
          {capitulo === "inferencia" && (
          <Capitulo id="inferencia">
            <Encabezado
              eyebrow="Resumen de la regresión"
              titulo="Qué tan bien ajusta el modelo"
              nota="Equivale a Análisis de datos › Regresión de Excel, con los nombres de cada valor explicados."
            />
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
              <Card pad="md" className="lg:col-span-3">
                <div className="grid grid-cols-2 gap-3">
                  <Stat label="R · correlación múltiple" value={fmt(r.R, 4)} hint="Excel: coeficiente de correlación múltiple" size="sm" />
                  <Stat label="R² · determinación" value={fmt(r.R2, 4)} hint={`${fmt(pctExplicado, 2)}% de la variación explicada`} size="sm" accent />
                  <Stat label="R² ajustado" value={fmt(r.R2Ajustado, 4)} hint="Descuenta el número de variables" size="sm" />
                  <Stat label="Error típico s" value={fmt(r.errorTipico, 4)} hint={`s = √CME · n = ${r.n} observaciones`} size="sm" />
                </div>
                {Number.isFinite(pctExplicado) && (
                  <div className="mt-6">
                    <div className="flex items-baseline justify-between text-[12px] mb-2 gap-3">
                      <span style={{ color: C_EXPLICADO }}>SCR · explicado · {fmt(pctExplicado, 2)}%</span>
                      <span style={{ color: C_ERROR }}>SCE · error · {fmt(100 - pctExplicado, 2)}%</span>
                    </div>
                    <div className="flex h-3 rounded-full overflow-hidden bg-[var(--surface-2)]" role="img"
                      aria-label={`${fmt(pctExplicado, 2)}% explicado, ${fmt(100 - pctExplicado, 2)}% error`}>
                      <div style={{ width: `${pctExplicado}%`, background: C_EXPLICADO }} />
                      <div style={{ width: `${100 - pctExplicado}%`, background: C_ERROR, opacity: 0.85 }} />
                    </div>
                    <p className="num text-[12px] text-[var(--muted)] mt-2">
                      STC = {fmtTabla(r.STC, 4)} = {fmtTabla(r.SCR, 4)} + {fmtTabla(r.SCE, 4)}
                    </p>
                  </div>
                )}
              </Card>

              <Card tone="elevated" pad="md" className="lg:col-span-2">
                <div className="label mb-2">¿Por qué R² ajustado?</div>
                <p className="text-[12.5px] text-white leading-relaxed">
                  Agregar una variable <span className="font-semibold">siempre</span> sube R², aunque esa variable no
                  sirva para nada. R² ajustado le cobra a cada variable un grado de libertad:
                </p>
                <div className="overflow-x-auto max-w-full text-[12.5px]">
                  <BlockMath math={`R^2_{aj} = 1 - (1 - R^2)\\frac{n-1}{n-k-1} = 1 - (1 - ${fmt(r.R2)})\\frac{${r.glTotal}}{${r.glError}} = ${fmt(r.R2Ajustado)}`} />
                </div>
                <p className="text-[12px] text-[var(--muted)] leading-relaxed">
                  Para comparar modelos con distinto número de variables se usa R² ajustado: si al agregar una variable
                  baja, esa variable sobra.
                </p>
              </Card>
            </div>

            <Encabezado
              eyebrow="Análisis de varianza"
              titulo="¿El modelo sirve en conjunto?"
              nota="La prueba F global: ¿al menos una de las variables x ayuda a explicar y?"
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
                        <td className="num py-3 pr-4 text-right" style={{ color: C_EXPLICADO }}>SCR = {fmtTabla(r.SCR, 4)}</td>
                        <td className="num py-3 pr-4 text-right">CMR = {fmtTabla(r.CMR, 4)}</td>
                        <td className="num py-3 pr-4 text-right font-semibold">{fmtInf(r.F, 4)}</td>
                        <td className="num py-3 text-right">{fmtP(r.valorP)}</td>
                      </tr>
                      <tr className="border-t border-[var(--border)]">
                        <td className="py-3 pr-4">Error <span className="text-[var(--muted-2)]">(residuos)</span></td>
                        <td className="num py-3 pr-4 text-right">{r.glError}</td>
                        <td className="num py-3 pr-4 text-right" style={{ color: C_ERROR }}>SCE = {fmtTabla(r.SCE, 4)}</td>
                        <td className="num py-3 pr-4 text-right">CME = {fmtTabla(r.CME, 4)}</td>
                        <td /><td />
                      </tr>
                      <tr className="border-t border-[var(--border-strong)]">
                        <td className="py-3 pr-4 font-medium">Total</td>
                        <td className="num py-3 pr-4 text-right font-medium">{r.glTotal}</td>
                        <td className="num py-3 pr-4 text-right font-medium">STC = {fmtTabla(r.STC, 4)}</td>
                        <td /><td /><td />
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 pt-4 border-t border-[var(--border)] space-y-1 text-[12px] overflow-x-auto">
                  <BlockMath math={`CMR = \\frac{SCR}{k} = \\frac{${fmt(r.SCR)}}{${r.k}} = ${fmt(r.CMR)} \\qquad CME = \\frac{SCE}{n-k-1} = \\frac{${fmt(r.SCE)}}{${r.glError}} = ${fmt(r.CME)}`} />
                  <BlockMath math={`F = \\frac{CMR}{CME} = \\frac{${fmt(r.CMR)}}{${fmt(r.CME)}} = ${fmtInf(r.F, 4).replace("∞", "\\infty")}`} />
                </div>
                <p className="mt-3 text-[12px] text-[var(--muted)] leading-relaxed">
                  Los grados de libertad cambian respecto a la regresión simple: la regresión tiene{" "}
                  <span className="num text-white">k = {r.k}</span> (uno por variable) y el error{" "}
                  <span className="num text-white">n − k − 1 = {r.glError}</span>.
                </p>
                <div className="mt-4 rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--surface-2)]/45 px-3.5 py-3 text-[12px] text-[var(--muted)] leading-relaxed">
                  <span className="text-white font-medium">Ojo con Excel.</span> En la versión en español, la
                  columna «Valor crítico de F» <span className="text-white">no es el valor crítico: es el valor p</span>{" "}
                  ({fmtP(r.valorP)}). El valor crítico real es{" "}
                  <span className="num text-white">F<sub>{alphaTxt}</sub>({r.k}, {r.glError}) = {fmt(fCrit, 4)}</span>.
                </div>
              </Card>

              <Card tone="elevated" pad="md" className="lg:col-span-2">
                <div className="label mb-2">Hipótesis</div>
                <div className="overflow-x-auto max-w-full">
                  <BlockMath math={`H_0: ${k <= 3 ? vars.map((_, j) => `\\beta_${j + 1}`).join(" = ") : `\\beta_1 = \\beta_2 = \\cdots = \\beta_${k}`} = 0`} />
                  <BlockMath math={`H_1: \\text{al menos un } \\beta_j \\neq 0`} />
                </div>
                <p className="text-[12px] text-[var(--muted)] mt-1.5 leading-relaxed">
                  H₀ dice que ninguna de las variables x sirve para explicar {ny}.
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
                        Se <span className="font-semibold">rechaza</span> H₀: con α = {alphaTxt}, al menos una de las
                        variables ayuda a explicar {ny}. Para saber cuáles, se revisa la prueba t de cada una.
                      </>
                    ) : (
                      <>
                        <span className="font-semibold">No se rechaza</span> H₀: con α = {alphaTxt} no hay evidencia de
                        que las variables x, en conjunto, expliquen {ny}.
                      </>
                    )}
                  </p>
                  {alphaValido && (
                    <p className="num text-[12px] text-[var(--muted)] mt-2">
                      {fmtInf(r.F, 3)} {seRechaza ? ">" : "≤"} {fmt(fCrit, 3)} · {pTxt(r.valorP)} {r.valorP < alpha ? "<" : "≥"} {alphaTxt}
                    </p>
                  )}
                </div>
              </Card>
            </div>

            <Encabezado
              eyebrow="Coeficientes"
              titulo="¿Qué variables aportan?"
              nota="La tabla inferior de Excel. Cada coeficiente se prueba contra cero por separado, con las demás variables dentro del modelo."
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
                    {r.b.map((bj, j) => (
                      <tr key={j} onClick={() => setCoefDetalle(j)}
                        className={cn("border-t border-[var(--border)] cursor-pointer transition-colors",
                          j === jDet ? "bg-[var(--accent)]/[.08]" : "hover:bg-white/[.025]")}>
                        <td className="py-3 pr-4">
                          <span className="inline-block max-w-[220px] truncate align-bottom" title={coefNombre(j)}>{coefNombre(j)}</span>
                          <div className="text-[11px] text-[var(--muted-2)]">Excel: {j === 0 ? "Intercepción" : `Variable X ${j}`}</div>
                        </td>
                        <td className="num py-3 pr-4 text-right font-semibold">{fmtTabla(bj, 4)}</td>
                        <td className="num py-3 pr-4 text-right">{fmtTabla(r.ee[j], 4)}</td>
                        <td className="num py-3 pr-4 text-right">{fmtInf(r.t[j], 4)}</td>
                        <td className="num py-3 pr-4 text-right">{fmtP(r.p[j])}</td>
                        <td className="num py-3 pr-4 text-right">{fmtTabla(bj - tCrit * r.ee[j], 4)}</td>
                        <td className="num py-3 pr-4 text-right">{fmtTabla(bj + tCrit * r.ee[j], 4)}</td>
                        <td className="py-3 text-right"><Significativo sig={sigCoef(j)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-5 pt-5 border-t border-[var(--border)]">
                <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
                  <div className="label">Desarrollo de un coeficiente</div>
                  <Segmentos
                    etiqueta="Coeficiente"
                    valor={jDet}
                    onCambio={setCoefDetalle}
                    opciones={etiquetasB.map((t, j) => ({ id: j, t }))}
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3 text-[13px]">
                  <div className="min-w-0 overflow-x-auto">
                    <div className="text-[12px] text-[var(--muted)] mb-1">Error típico, con c{["₀", ...SUB][jDet]}{["₀", ...SUB][jDet]} de la diagonal de (XᵀX)⁻¹</div>
                    <BlockMath math={`s_{b_{${jDet}}} = s\\sqrt{c_{${jDet}${jDet}}} = ${fmt(r.errorTipico)}\\sqrt{${fmt(r.inversa[jDet][jDet], decimalesMatriz([r.inversa[jDet][jDet]]))}} = ${fmt(r.ee[jDet])}`} />
                  </div>
                  <div className="min-w-0 overflow-x-auto">
                    <div className="text-[12px] text-[var(--muted)] mb-1">Estadístico de prueba, H₀: β{["₀", ...SUB][jDet]} = 0</div>
                    <BlockMath math={`t = \\frac{b_{${jDet}}}{s_{b_{${jDet}}}} = \\frac{${fmt(r.b[jDet])}}{${fmt(r.ee[jDet])}} = ${fmtInf(r.t[jDet], 4).replace("∞", "\\infty")}`} />
                  </div>
                  <div className="min-w-0 md:col-span-2 overflow-x-auto">
                    <div className="text-[12px] text-[var(--muted)] mb-1">Intervalo de confianza, con gl = n − k − 1 = {r.glError}</div>
                    <BlockMath math={`b_{${jDet}} \\pm t_{${alphaValido ? fmt(alpha / 2, 4) : "\\alpha/2"},\\,${r.glError}}\\; s_{b_{${jDet}}} = ${fmt(r.b[jDet])} \\pm (${fmt(tCrit)})(${fmt(r.ee[jDet])}) \\;\\Rightarrow\\; [${fmt(r.b[jDet] - tCrit * r.ee[jDet])},\\ ${fmt(r.b[jDet] + tCrit * r.ee[jDet])}]`} />
                  </div>
                </div>
              </div>

              {alphaValido && (
                <div className="mt-5 pt-5 border-t border-[var(--border)] text-[13px] leading-relaxed space-y-2">
                  <div className="label">Conclusión</div>
                  <ul className="space-y-1.5">
                    {vars.map((_, j) => {
                      const sig = sigCoef(j + 1);
                      return (
                        <li key={j} className="flex gap-2.5">
                          <span className="h-1.5 w-1.5 rounded-full mt-2 shrink-0" style={{ background: sig ? C_EXPLICADO : "var(--muted-2)" }} />
                          <span className={sig ? "text-white" : "text-[var(--muted)]"}>
                            {sig ? (
                              <><span className="font-semibold">{nombresX[j]}</span> sí aporta: {pTxt(r.p[j + 1])} &lt; {alphaTxt}, aun teniendo en cuenta {k > 1 ? "las demás variables" : "el modelo"}.</>
                            ) : (
                              <><span className="font-semibold">{nombresX[j]}</span> no aporta por sí sola: {pTxt(r.p[j + 1])} ≥ {alphaTxt}.{k > 1 && !(seRechaza && aportan.length === 0) && " Se podría quitar y volver a ajustar el modelo."}</>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {seRechaza && k > 1 && aportan.length === 0 && (
                    <p className="rounded-[var(--r-sm)] border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3 py-2 text-[12px] text-[#fcd34d]">
                      La F dice que el modelo sirve, pero ninguna t sale significativa. Es el síntoma típico de
                      multicolinealidad: las variables se reparten la misma información. Revisa la sección de abajo.
                    </p>
                  )}
                </div>
              )}
            </Card>

            {k >= 2 && (
              <>
                <Encabezado
                  eyebrow="Multicolinealidad"
                  titulo="¿Las variables x se repiten entre sí?"
                  nota="Si dos variables x están muy correlacionadas, el modelo no puede separar el efecto de cada una y sus coeficientes se vuelven inestables."
                />
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
                  <Card pad="md" className="lg:col-span-3">
                    <div className="label mb-3">Correlación entre las variables x</div>
                    <div className="overflow-x-auto">
                      <table className="text-[12.5px] border-collapse">
                        <thead>
                          <tr>
                            <th />
                            {vars.map((_, j) => <th key={j} className="num px-3 pb-2 text-right font-normal text-[var(--muted)]">{xNom(j)}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          {r.correlacionesX.map((fila, i) => (
                            <tr key={i}>
                              <th className="num pr-3 py-1 text-left font-normal text-[var(--muted)]" title={nombresX[i]}>{xNom(i)}</th>
                              {fila.map((v, j) => {
                                const a = Math.abs(v);
                                const fuerte = i !== j && a >= 0.7;
                                return (
                                  <td key={j} className="num px-3 py-2 text-right rounded-[4px]"
                                    style={{
                                      background: i === j ? "transparent" : `rgba(${fuerte ? "245,158,11" : "124,92,255"},${0.06 + a * 0.3})`,
                                      color: i === j ? "var(--muted-2)" : fuerte ? "#fcd34d" : "#ffffff",
                                    }}>
                                    {fmt(v, 4)}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-3 text-[12px] text-[var(--muted-2)] leading-relaxed">
                      Una correlación mayor a 0.7 en valor absoluto entre dos variables x ya es motivo de atención.
                    </p>
                  </Card>

                  <Card tone="elevated" pad="md" className="lg:col-span-2">
                    <div className="label mb-2">Factor de inflación de la varianza (VIF)</div>
                    <ul className="space-y-1.5 text-[13px]">
                      {r.vif.map((v, j) => (
                        <li key={j} className="flex items-baseline justify-between gap-3">
                          <span className="text-[var(--muted)] truncate" title={nombresX[j]}>
                            <span className="num text-white mr-2">{xNom(j)}</span>{nombresX[j]}
                          </span>
                          <span className={cn("num", v >= 10 ? "text-[#fca5a5] font-semibold" : v >= 5 ? "text-[#fcd34d]" : "text-white")}>
                            {Number.isFinite(v) ? fmt(v, 3) : "∞"}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="text-[12.5px] mt-2 overflow-x-auto"><BlockMath math={`VIF_j = \\frac{1}{1 - R_j^2}`} /></div>
                    <p className="text-[12px] text-[var(--muted)] leading-relaxed">
                      R²ⱼ es lo bien que las demás x explican a xⱼ. VIF = 1 es lo ideal; arriba de 5 hay que tener
                      cuidado y arriba de 10 la multicolinealidad es grave.
                    </p>
                    <div className={cn("mt-3 rounded-[var(--r-sm)] border px-3 py-2.5 text-[12.5px] leading-relaxed",
                      nivelColinealidad === "nada" ? "border-[var(--accent-2)]/40 bg-[var(--accent-2)]/10 text-white"
                        : nivelColinealidad === "moderada" ? "border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#fcd34d]"
                          : "border-[#ef4444]/40 bg-[#ef4444]/10 text-[#fca5a5]")}>
                      {nivelColinealidad === "nada"
                        ? "Sin problema de multicolinealidad: cada variable aporta información distinta."
                        : nivelColinealidad === "moderada"
                          ? "Multicolinealidad moderada: interpreta con cuidado los coeficientes de las variables relacionadas."
                          : "Multicolinealidad grave: los coeficientes no son confiables. Conviene quitar una de las variables relacionadas."}
                    </div>
                  </Card>
                </div>
              </>
            )}
          </Capitulo>
          )}

          {/* ════════════ IV · SUPUESTOS ════════════ */}
          {capitulo === "supuestos" && diag && (
          <Capitulo id="supuestos">
            <Encabezado
              eyebrow="Supuestos del error"
              titulo="¿Se cumplen los supuestos?"
              nota="Los mismos cuatro supuestos de la regresión simple. Toca uno para ver la gráfica que lo revisa."
            />
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
              <Card pad="sm" className="lg:col-span-2 space-y-3">
                <div className="px-1 pt-1">
                  <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
                    El modelo supone que cada dato es el {k === 2 ? "plano" : "modelo"} verdadero más un error aleatorio:
                  </p>
                  <div className="overflow-x-auto">
                    <BlockMath math={`y = \\beta_0 + ${k <= 3 ? vars.map((_, j) => `\\beta_${j + 1} x_${j + 1}`).join(" + ") : `\\beta_1 x_1 + \\cdots + \\beta_${k} x_${k}`} + \\varepsilon`} />
                  </div>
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
                            <span className={cn("num text-[11.5px]", activo ? "text-[var(--accent)]" : "text-[var(--muted-2)]")}>{i + 1}</span>
                            <span className={cn("text-[13.5px] font-medium", activo ? "text-white" : "text-[var(--muted)]")}>{s.titulo}</span>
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
                    {vista === "x-residuo" && k > 1 && (
                      <Segmentos
                        className="mb-3"
                        etiqueta="Variable"
                        valor={Math.min(varResiduo, k - 1)}
                        onCambio={setVarResiduo}
                        opciones={vars.map((_, j) => ({ id: j, t: <span title={nombresX[j]}>{xNom(j)} · {nombresX[j].length > 18 ? `${nombresX[j].slice(0, 17)}…` : nombresX[j]}</span> }))}
                      />
                    )}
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
                      <p className="num mt-3 pt-3 border-t border-[var(--border)] text-[12px] text-[var(--muted)]">{g.dato}</p>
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
                          { t: "Pronóstico ŷ", e: "" },
                          { t: "Residuo", e: "y − ŷ" },
                          { t: "Residuo estándar", e: "(y − ŷ) / s" },
                        ].map((h, j) => (
                          <th key={j} className={cn("px-2.5 pb-2.5 align-bottom font-medium", j === 0 ? "text-left" : "text-right")}>
                            <div className="label">{h.t}</div>
                            {h.e && <div className="text-[10.5px] font-normal text-[var(--muted-2)] mt-0.5">{h.e}</div>}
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
                          <tr key={id} tabIndex={0} onClick={() => alternar(id)}
                            onKeyDown={ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); alternar(id); } }}
                            aria-selected={activa}
                            className={cn(
                              "border-t border-[var(--border)] cursor-pointer transition-colors outline-none focus-visible:bg-white/[.04]",
                              activa ? "bg-[var(--accent)]/[.10]" : "hover:bg-white/[.025]",
                            )}>
                            <td className="px-2.5 py-2 text-[var(--muted)]">
                              <span className="num text-[var(--muted-2)] mr-2">{i + 1}</span>{f.etiqueta}
                            </td>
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
