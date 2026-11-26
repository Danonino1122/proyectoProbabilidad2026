"use client";

// Piezas que comparten los módulos de regresión simple y múltiple, para que
// los dos se vean y se usen igual.

import { Input } from "@/components/ui/Input";
import { cn, fmt } from "@/lib/utils";

// ── Colores con significado ─────────────────────────────
// Se usan igual en tablas, gráficas y textos: "cian" siempre quiere decir
// "lo que explica el modelo" y "ámbar" siempre quiere decir "error".
export const C_EXPLICADO = "#22d3ee";
export const C_ERROR = "#f59e0b";
export const C_SELECCION = "#7c5cff";
export const C_PUNTO = "#ededf0";

export const NIVELES = [0.1, 0.05, 0.01];

// ── Formato de números ──────────────────────────────────

/** Números de tabla: decimales fijos y separador de miles, para que las columnas se alineen. */
export const fmtTabla = (n: number, d: number) =>
  Number.isFinite(n)
    ? n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })
    : "—";

/** Cuántos decimales lleva una columna según el tamaño de sus valores. */
export const decimalesPara = (valores: number[]) => {
  const m = Math.max(0, ...valores.map(v => Math.abs(v)).filter(Number.isFinite));
  return m >= 100 ? 2 : 4;
};

/** Decimales con los que vienen capturados los datos (4.0 → 1, 1595 → 0), hasta 4. */
export const decimalesOriginales = (valores: number[]) =>
  Math.min(4, Math.max(0, ...valores.map(v => {
    const t = String(v);
    return t.includes(".") ? t.split(".")[1].length : 0;
  })));

export const fmtP = (p: number) => (!Number.isFinite(p) ? "—" : p < 0.0001 ? "< 0.0001" : fmt(p, 4));
/** "p = 0.0034" o "p < 0.0001", para redactar sin que quede "p = < 0.0001". */
export const pTxt = (p: number) => (Number.isFinite(p) && p < 0.0001 ? "p < 0.0001" : `p = ${fmtP(p)}`);
export const fmtInf =(x: number, d = 4) => (x === Infinity ? "∞" : x === -Infinity ? "−∞" : fmt(x, d));

/** Pone en minúscula la primera letra para usar un nombre a media oración
 *  ("Capacidad para equipaje" → "capacidad para equipaje"), salvo siglas como "PIB". */
export const enOracion = (s: string) =>
  s.length > 1 && s[1] === s[1].toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(s[1])
    ? s
    : s.charAt(0).toLowerCase() + s.slice(1);

// ── Botones ─────────────────────────────────────────────

export const botonSecundario =
  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--surface-2)]/50 text-[12.5px] text-[var(--muted)] hover:text-white hover:border-[var(--border-strong)] transition-colors";
export const botonPrimario =
  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--r-sm)] border border-[var(--accent)]/45 bg-[var(--accent)]/12 text-[12.5px] text-white hover:bg-[var(--accent)]/20 transition-colors";

// ── Maquetación ─────────────────────────────────────────

export interface CapituloDef<T extends string> {
  id: T;
  n: string;
  t: string;
  corto: string;
  d: string;
}

export function Capitulo({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <section id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`} className="space-y-6 scroll-mt-28">
      {children}
    </section>
  );
}

/** Barra fija de pestañas de los capítulos (I a IV). */
export function BarraCapitulos<T extends string>({ capitulos, actual, onCambio }: {
  capitulos: CapituloDef<T>[]; actual: T; onCambio: (id: T) => void;
}) {
  return (
    <div id="pestanas" className="sticky top-0 z-30 -mx-3 px-3 py-2.5 bg-[var(--background)]/85 backdrop-blur-md border-b border-[var(--border)]">
      <div
        role="tablist"
        aria-label="Capítulos del módulo"
        className="grid grid-cols-4 gap-2"
        onKeyDown={e => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          const i = capitulos.findIndex(c => c.id === actual);
          const sig = capitulos[(i + (e.key === "ArrowRight" ? 1 : capitulos.length - 1)) % capitulos.length].id;
          onCambio(sig);
          document.getElementById(`tab-${sig}`)?.focus();
        }}
      >
        {capitulos.map(c => {
          const activo = c.id === actual;
          return (
            <button
              key={c.id}
              id={`tab-${c.id}`}
              role="tab"
              aria-selected={activo}
              aria-controls={`panel-${c.id}`}
              tabIndex={activo ? 0 : -1}
              onClick={() => onCambio(c.id)}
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
  );
}

/** Si se cambia de pestaña desde abajo, se sube al inicio del capítulo.
 *  La barra es fija (sticky), así que lo que se mide es el panel: si su
 *  inicio ya quedó tapado por la barra, se lleva justo debajo de ella. */
export function subirAPestanas() {
  const barra = document.getElementById("pestanas");
  const panel = document.querySelector<HTMLElement>('[role="tabpanel"]');
  if (!barra || !panel) return;
  if (panel.getBoundingClientRect().top < barra.getBoundingClientRect().bottom) {
    panel.scrollIntoView({ block: "start" });
  }
}

/** Control segmentado pequeño para cambiar de vista dentro de una tarjeta. */
export function Segmentos<T extends string | number>({ opciones, valor, onCambio, etiqueta, className }: {
  opciones: { id: T; t: React.ReactNode }[]; valor: T; onCambio: (v: T) => void; etiqueta: string; className?: string;
}) {
  return (
    <div role="group" aria-label={etiqueta}
      className={cn("inline-flex flex-wrap gap-1 p-1 rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--surface-2)]/45", className)}>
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

export function Encabezado({ eyebrow, titulo, nota }: { eyebrow: string; titulo: string; nota?: string }) {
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

export function Chip({ activo, onClick, color, children }: {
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

/** Nivel de significancia α con atajos 0.10, 0.05 y 0.01. */
export function SelectorAlpha({ alphaRaw, setAlphaRaw }: { alphaRaw: string; setAlphaRaw: (v: string) => void }) {
  const alpha = Number(alphaRaw);
  const valido = alphaRaw.trim() !== "" && Number.isFinite(alpha) && alpha > 0 && alpha < 1;
  return (
    <div>
      <div className="label mb-2">Nivel de significancia α</div>
      <div className="flex gap-1.5">
        <Input
          type="number" step="0.001" min="0" max="1"
          value={alphaRaw}
          onChange={e => setAlphaRaw(e.target.value)}
          aria-label="Nivel de significancia"
          className={cn("w-[38%]", !valido && "border-[#ef4444]/60")}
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
      <p className={cn("mt-1.5 text-[12px]", valido ? "text-[var(--muted-2)]" : "text-[#ef4444]")}>
        {valido
          ? <>Confianza del <span className="num">{fmt((1 - alpha) * 100, 2)}%</span> para intervalos y pruebas.</>
          : "α debe ser un número entre 0 y 1 (por ejemplo 0.04)."}
      </p>
    </div>
  );
}

/** Insignia "Sí / No" para la columna de significancia. */
export function Significativo({ sig }: { sig: boolean | null }) {
  if (sig === null) return <>—</>;
  return (
    <span className={cn("text-[12px] px-2 py-0.5 rounded-full border",
      sig ? "border-[var(--accent-2)]/45 text-[var(--accent-2)]" : "border-[var(--border-strong)] text-[var(--muted)]")}>
      {sig ? "Sí" : "No"}
    </span>
  );
}
