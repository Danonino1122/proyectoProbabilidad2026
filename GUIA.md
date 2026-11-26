# 📚 Guía del Proyecto — ProbaLab

Esta guía explica **qué hace cada archivo** y **por qué está así**, pensada para que entiendas el código y puedas defenderlo en la exposición.

---

## 🏗️ ¿Qué es este proyecto?

Es una **aplicación web** hecha con **Next.js** (un framework de React). Funciona en el navegador, es rápida, se ve profesional y se puede desplegar gratis en internet si quieres.

### Stack (tecnologías usadas)

| Tecnología | ¿Para qué sirve? |
|---|---|
| **Next.js + React** | Estructura de la aplicación y componentes reutilizables |
| **TypeScript** | JavaScript con tipos — evita errores antes de ejecutar |
| **Tailwind CSS** | Estilos rápidos escritos directo en el HTML |
| **Plotly.js** | Librería de gráficas interactivas (se puede hacer zoom, hover, etc.) |
| **KaTeX** | Renderiza fórmulas matemáticas como LaTeX |
| **lucide-react** | Íconos |

---

## 📁 Estructura de carpetas

```
C:\ProyectoProbabilidad\
│
├── src/
│   ├── app/                    ← cada carpeta = una ruta/página
│   │   ├── layout.tsx          ← plantilla común a todas las páginas
│   │   ├── page.tsx            ← página de inicio "/"
│   │   ├── globals.css         ← estilos globales (colores, tema oscuro)
│   │   ├── varianza/page.tsx   ← módulo de varianza  "/varianza"
│   │   ├── valor-esperado/page.tsx
│   │   ├── normal/page.tsx
│   │   ├── t-student/page.tsx  ← módulo t de Student  "/t-student"
│   │   ├── anova/page.tsx      ← módulo de ANOVA      "/anova"
│   │   ├── regresion/page.tsx  ← regresión lineal simple "/regresion"
│   │   ├── regresion-multiple/page.tsx ← regresión múltiple "/regresion-multiple"
│   │   └── problemas/page.tsx
│   │
│   ├── components/             ← piezas de UI reutilizables
│   │   ├── Sidebar.tsx         ← menú lateral izquierdo
│   │   ├── PlotClient.tsx      ← wrapper de Plotly
│   │   ├── regresion/piezas.tsx ← piezas que comparten las dos regresiones (pestañas, α, colores)
│   │   └── ui/                 ← botones, cards, inputs
│   │
│   └── lib/                    ← lógica/matemáticas sin UI
│       ├── stats.ts            ← media, varianza, E(X)...
│       ├── normal.ts           ← Φ(z), inversa, densidad
│       ├── tstudent.ts         ← densidad, acumulada e inversa de la t
│       ├── special.ts          ← lnGamma y beta incompleta (las usan la t y la F)
│       ├── fisher.ts           ← distribución F, valores críticos
│       ├── anova.ts            ← sumas de cuadrados y tabla ANOVA
│       ├── lsd.ts              ← LSD de Fisher, comparaciones por pares
│       ├── regresion.ts        ← mínimos cuadrados, r², ANOVA de la regresión, predicción
│       ├── regresionMultiple.ts ← matrices, (XᵀX)⁻¹, F global, t por variable, VIF
│       └── utils.ts            ← helpers (cn, parseNumberList, fmt)
│
├── package.json                ← lista de dependencias
└── GUIA.md                     ← este archivo
```

**Regla de oro:** Next.js convierte automáticamente las carpetas dentro de `src/app/` en URLs. Así que `src/app/varianza/page.tsx` es la página en `http://localhost:3000/varianza`.

---

## 🧠 Conceptos clave que vas a ver en el código

### 1. Componentes de React
Un **componente** es una función que devuelve HTML. Ejemplo:
```tsx
function Saludo() {
  return <h1>Hola mundo</h1>;
}
```

### 2. Hooks (useState, useMemo)
- `useState` — guarda un valor que puede cambiar (ej: lo que escribe el usuario).
- `useMemo` — recalcula algo solo cuando cambian sus dependencias (evita cálculos innecesarios).

```tsx
const [raw, setRaw] = useState("12, 15, 14");  // dato editable
const data = useMemo(() => parseNumberList(raw), [raw]);  // se recalcula cuando "raw" cambia
```

### 3. Renderizado reactivo
Cuando el usuario escribe algo, React **recalcula automáticamente** todo lo que depende de ese dato y actualiza la pantalla. **Por eso el proyecto es dinámico**: no hay que recargar ni apretar un botón "calcular".

---

## 📐 El módulo de Varianza — explicado línea por línea

Archivo: `src/app/varianza/page.tsx`

### Paso 1: El usuario escribe los datos
```tsx
const [raw, setRaw] = useState(EXAMPLE);  // texto tal cual escribe
const data = useMemo(() => parseNumberList(raw), [raw]);  // array de números
```
`parseNumberList` está en `src/lib/utils.ts` — toma el texto `"12, 15, 14"` y devuelve `[12, 15, 14]`.

### Paso 2: Calculamos todo
```tsx
const m    = mean(data);            // media
const varS = varianceSample(data);  // varianza muestral  (÷ n−1)
const varP = variancePop(data);     // varianza poblacional (÷ n)
const sS   = stdSample(data);       // desviación estándar muestral
```

Las fórmulas viven en `src/lib/stats.ts`:

```ts
export function varianceSample(data: number[]): number {
  const n = data.length;
  const m = mean(data);
  return data.reduce((acc, x) => acc + (x - m) ** 2, 0) / (n - 1);
}
```

**¿Qué hace?** Aplica literalmente la fórmula matemática:
$$s^2 = \frac{1}{n-1}\sum (x_i - \bar{x})^2$$

### Paso 3: Mostramos los resultados
Con los componentes `<Stat>` (las tarjetas con números grandes) y una tabla que muestra cada `xᵢ`, `xᵢ − x̄`, y `(xᵢ − x̄)²`.

### Paso 4: Graficamos con Plotly
```tsx
<PlotClient data={[histo]} layout={...} />
```
Un histograma con una línea vertical en la media.

### Paso 5: Fórmulas matemáticas bonitas con KaTeX
```tsx
<BlockMath math={`s^2 = \\frac{${sumSq}}{${n-1}} = ${varS}`} />
```
`BlockMath` convierte texto LaTeX en una fórmula matemática renderizada en pantalla.

---

## 🎲 El módulo de Valor Esperado

Archivo: `src/app/valor-esperado/page.tsx`

### Idea
El usuario mete una tabla de valores `X` y probabilidades `P(X)`. Calculamos:

$$E(X) = \sum x_i \cdot P(x_i)$$
$$Var(X) = \sum (x_i - \mu)^2 \cdot P(x_i)$$

### Validación importante
```tsx
const isValid = xs.length > 0 && Math.abs(sumP - 1) < 1e-6 && ps.every(p => p >= 0);
```
**Solo calculamos si las probabilidades suman 1** (regla fundamental de probabilidad). Si no, mostramos aviso rojo.

---

## 🔔 El módulo de Normal Estándar

Archivo: `src/app/normal/page.tsx` + lógica en `src/lib/normal.ts`

### El problema
La función de distribución acumulada Φ(z) no tiene fórmula cerrada:

$$\Phi(z) = \int_{-\infty}^{z} \frac{1}{\sqrt{2\pi}} e^{-t^2/2} \, dt$$

Así que se usa una **aproximación numérica** (Abramowitz & Stegun, error menor a 7.5×10⁻⁸):

```ts
export function cdfNormal(z: number): number {
  // ... usa la función de error erf con constantes pre-calculadas
}
```

Es la misma aproximación que usan las calculadoras y Excel. **Precisión: 7 decimales.**

### 4 tipos de probabilidad
| Tipo | Fórmula |
|---|---|
| `P(Z < a)` | Φ(a) |
| `P(Z > a)` | 1 − Φ(a) |
| `P(a < Z < b)` | Φ(b) − Φ(a) |
| `P(Z<a o Z>b)` | Φ(a) + 1 − Φ(b) |

### La gráfica
Plotly dibuja:
1. La curva de densidad (campana azul)
2. Un área sombreada morada según el modo elegido
3. Líneas verticales punteadas en `a` y `b`

Todo se **recalcula en vivo** cuando mueves los valores.

---

## 📈 El módulo de t de Student

Archivo: `src/app/t-student/page.tsx` + lógica en `src/lib/tstudent.ts`

### ¿Por qué existe esta distribución?
Para calcular probabilidades sobre la media usamos $Z = \frac{\bar{X} - \mu}{\sigma/\sqrt{n}}$, pero eso
exige **conocer σ**. En la práctica casi nunca se conoce: se estima con la desviación muestral `s`.
Al sustituirla, el estadístico deja de ser normal y pasa a seguir una **t de Student**:

$$T = \frac{\bar{X} - \mu}{s/\sqrt{n}} \sim t_{\nu}, \qquad \nu = n - 1$$

La `t` es acampanada y simétrica como la normal, pero con **colas más pesadas**: refleja la
incertidumbre extra de haber estimado σ. Por eso sus valores críticos son siempre **mayores** que
los de `z`, y el intervalo de confianza sale más ancho.

### Grados de libertad (ν)
Es el único parámetro de la distribución. Con una muestra de tamaño `n` se usa **ν = n − 1**
(se pierde un grado de libertad al estimar la media). Cuanto mayor es ν, más se parece la `t` a la
normal — de hecho $t_{\nu} \to N(0,1)$ cuando $\nu \to \infty$. Esto se ve en vivo en la gráfica:
la curva `t` (cian) está superpuesta a la N(0,1) (punteada gris), y al subir ν se van juntando.

### El problema técnico
La acumulada de la `t` tampoco tiene fórmula cerrada, y aquí ni siquiera basta una aproximación
tipo erf. Se resuelve con la **función beta incompleta regularizada**:

$$F(t;\nu) = 1 - \tfrac{1}{2} I_{x}\!\left(\tfrac{\nu}{2}, \tfrac{1}{2}\right), \qquad x = \frac{\nu}{\nu + t^2} \quad (t > 0)$$

En `src/lib/tstudent.ts` eso se implementa en tres piezas:

| Función | Qué hace |
|---|---|
| `lnGamma(x)` | ln Γ(x) por la aproximación de **Lanczos** (la fórmula de la densidad tiene dos gammas) |
| `regularizedIncompleteBeta(a,b,x)` | Iₓ(a,b) por **fracción continua** (método modificado de Lentz) |
| `invT(p, ν)` | El valor crítico K, por **bisección** sobre la acumulada |

La inversa se hace por bisección porque `F` es continua y estrictamente creciente: se parte el
intervalo a la mitad unas 300 veces hasta clavar el valor. Es lento en teoría e instantáneo en la
práctica, y sobre todo **es fácil de explicar y de verificar**.

> **Precisión comprobada:** los valores que produce coinciden con la tabla t impresa en los 3
> decimales que la tabla trae (ν = 1, 5, 10, 20, 30, 60, 120). Con ν = 100000 devuelve 1.9600,
> que es exactamente el `z` de la normal — justo lo que debe pasar.

### Lo que muestra la página
- **Modo directo** (dado t, calcula la probabilidad) e **inverso** (dado p, calcula K), igual que
  el módulo de la normal — los 7 modos son los mismos, para que se usen igual.
- **Comparación con z**: en modo inverso muestra cuánto excede el valor `t` al `z` equivalente.
  Con ν = 10 y 95%: t = 2.2281 contra z = 1.96, o sea 0.268 más ancho.
- **Media y varianza**: `E(T) = 0` solo si ν > 1, y `Var(T) = ν/(ν−2)` solo si ν > 2. Con ν = 1
  (que es la distribución de Cauchy) la página muestra **"No existe"** — no es un error, es un
  resultado real y vale la pena mencionarlo en la exposición.
- **Tabla de valores críticos** generada al vuelo para el ν elegido: es el renglón de la tabla t
  impresa, pero calculado en el momento.

---

## 🧪 El módulo de ANOVA

Archivos: `src/app/anova/page.tsx`, con la lógica repartida en `src/lib/anova.ts`
(las sumas de cuadrados), `src/lib/fisher.ts` (la distribución F) y
`src/lib/special.ts` (las funciones matemáticas compartidas).

### La idea en una frase
ANOVA responde **"¿estas medias son realmente distintas, o la diferencia es casualidad?"**
comparando varios grupos a la vez. Y lo hace **partiendo la variación total en dos pedazos**.

### Las tres sumas (notación de clase)

| Sigla | Nombre | Fórmula | Qué mide |
|---|---|---|---|
| **STC** | Suma total de cuadrados | $\sum\sum(y_{ij} - \bar{y}_{..})^2$ | Cuánto se alejan **todas** las observaciones del promedio general |
| **SCT** | Suma de cuadrados del tratamiento | $n\sum(\bar{y}_{i.} - \bar{y}_{..})^2$ | Qué tan separadas están las medias de los grupos — variación **explicada** |
| **SCE** | Suma de cuadrados del error | $\sum\sum(y_{ij} - \bar{y}_{i.})^2$ | Dispersión **dentro** de cada grupo — variación **no explicada** |

> ⚠️ **Ojo con las siglas.** Muchos libros usan SCT para la suma *total*. Nosotros seguimos la
> notación del profesor, donde **STC es la total** y **SCT es la del tratamiento**. Si consultas
> otra fuente, revisa primero qué significa cada letra ahí.

La relación clave, que el módulo muestra como verificación:

$$STC = SCT + SCE$$

Los grados de libertad se reparten igual: $(N-1) = (k-1) + (N-k)$.

### De las sumas al estadístico F
Dividiendo cada suma entre sus grados de libertad se obtienen los **cuadrados medios**, y su
cociente es el estadístico de prueba:

$$CMT = \frac{SCT}{k-1}, \qquad CME = \frac{SCE}{N-k}, \qquad F = \frac{CMT}{CME}$$

**Por qué funciona:** si el tratamiento no influyera, ambos cuadrados medios estarían estimando
lo mismo y F rondaría 1. Mientras más grande sea F, más difícil es explicar las diferencias por
puro azar. Si F supera el valor crítico, se rechaza $H_0$.

### El detalle técnico que vale la pena contar
La F se calcula con la **misma función beta incompleta regularizada** que ya usaba la t de Student:

$$P(F \leq x) = I_{\frac{d_1 x}{d_1 x + d_2}}\left(\frac{d_1}{2}, \frac{d_2}{2}\right)$$

Por eso al agregar ANOVA se movió esa función (junto con `lnGamma`) de `tstudent.ts` a un archivo
nuevo, **`special.ts`**, y ahora la comparten la t y la F. No hubo que programar matemática nueva:
solo conectar la que ya estaba probada. Es un buen ejemplo de *reutilizar en vez de duplicar*.

> **Precisión comprobada:** los valores críticos coinciden con la tabla F impresa
> (F₀.₀₅(2,12) = 3.885, F₀.₀₁(3,20) = 4.938, etc.), y el ejemplo de clase de los automóviles
> reproduce exactamente SCT = 70, SCE = 24, STC = 94 y F = 17.5.

### Lo que muestra la página
- **Captura dinámica de tratamientos**: agregar, quitar y renombrar grupos. Acepta **tamaños
  desiguales** (cuando no están balanceados, la fórmula del SCT cambia sola a $\sum n_i(\cdots)^2$).
- **El ejemplo de clase precargado** (Malibu / Altima / Passat) para comparar contra el cuaderno.
- **Tabla ANOVA** con las tres filas de siempre y la verificación STC = SCT + SCE.
- **Valor p**, que a mano es imposible: con la tabla solo puedes decir "cae en la región de
  rechazo", aquí sale el número exacto.
- **Gráfica de los grupos** con sus medias (rombos) y la media global — hace *visible* por qué se
  rechaza o no.
- **Curva F con la región de rechazo sombreada**, y **α de captura libre**: acepta cualquier valor
  entre 0 y 1 (0.04, 0.025, 0.005…), con botones rápidos para 0.10, 0.05 y 0.01. Debajo del campo
  se muestra el nivel de confianza equivalente. Esto importa porque las tablas impresas solo traen
  unas pocas columnas de α, mientras que aquí el valor crítico se calcula para el que pidan.
- **Desarrollo paso a paso** con tus números ya sustituidos, igual que se hace en el pizarrón.

### Casos límite que el módulo maneja
- Si un grupo queda vacío, **se ignora** y se calcula con los demás.
- Con menos de 2 tratamientos, o sin grados de libertad para el error, avisa en vez de mostrar
  números sin sentido.
- Si no hay ninguna variación dentro de los grupos, CME = 0 y **F se va a infinito**. No es un
  error: es evidencia máxima, y la página lo muestra como ∞ y rechaza $H_0$.

### Lo que ANOVA **no** dice — y el LSD sí
Rechazar $H_0$ significa que **al menos una** media difiere, pero **no cuál**. Eso lo responde el
**procedimiento LSD de Fisher**, incluido en la misma página (`src/lib/lsd.ts`).

El LSD calcula un umbral y compara las medias **de dos en dos**:

$$LSD = t_{\alpha/2,\;N-k}\sqrt{CME\left(\frac{1}{n_i} + \frac{1}{n_j}\right)}$$

$$\text{Se rechaza } H_0 \text{ del par si } |\bar{x}_i - \bar{x}_j| \geq LSD$$

Para cada par se muestran sus hipótesis ($H_0: \mu_i = \mu_j$ contra $H_a: \mu_i \neq \mu_j$), la
sustitución numérica y la conclusión en palabras, igual que se escribe a mano.

**Dos cosas que vale la pena poder explicar:**

1. **Por qué usa el CME y no la varianza de cada par.** Esa es justo la ventaja del LSD: el CME
   estima el error con **todas** las observaciones, así que tiene $N-k$ grados de libertad en vez
   de los pocos que daría una t aplicada a dos grupos sueltos. Es una prueba más precisa.
2. **Por qué solo se aplica si el ANOVA rechazó $H_0$.** Comparar todos los pares sin ese filtro
   infla la probabilidad de encontrar diferencias que en realidad son azar. Si el ANOVA no rechazó,
   la página calcula igual pero muestra una advertencia.

> **Verificado contra los ejercicios de clase (Actividad 3.2):** el programa reproduce ambos.
> En el de los tres tratamientos: SCT = 570, SCE = 66, STC = 636, F = 51.8182 y LSD = 3.232.
> En el de las cuatro máquinas: SCT = 57.765, SCE = 19.26, STC = 77.025, F = 19.9948, LSD = 1.182,
> y de las 6 comparaciones la única que no se rechaza es M₂ vs M₃ (|9.1 − 9.9| = 0.8 < LSD),
> exactamente como salió a mano.

### Conclusiones dinámicas
Hay un campo **"¿Qué se compara en el problema?"** donde se escribe el sustantivo del enunciado
(máquinas, automóviles, fertilizantes…). La decisión y las conclusiones se redactan con esa
palabra: *"hay evidencia de que al menos una media de entre las 4 **máquinas** es distinta"*. Si se
deja vacío, usa "tratamientos". Los nombres de cada grupo también son editables, así que las
comparaciones salen como "M₁ vs M₂" o "Malibu vs Passat" según se capturen.

---

## 📉 El módulo de Regresión lineal simple

Archivos: `src/app/regresion/page.tsx` (interfaz) y `src/lib/regresion.ts` (matemáticas)

### La idea en una frase
Encontrar la recta **ŷ = b₀ + b₁x** que mejor describe cómo cambia *y* cuando cambia *x*. "Mejor"
quiere decir que la suma de los errores al cuadrado, Σ(yᵢ − ŷᵢ)², sea la más pequeña posible:
por eso se llama **mínimos cuadrados**.

### Cómo se calcula (método de clase: por desviaciones)
```
b₁ = Σ(xᵢ − x̄)(yᵢ − ȳ) / Σ(xᵢ − x̄)²        ← "multiplicación" / "(Xi − prom x)^2"
b₀ = ȳ − b₁·x̄
```
La variación de y se parte en dos, igual que en ANOVA:

| Sigla | Nombre | Fórmula | Qué mide |
|---|---|---|---|
| **STC** | Suma total de cuadrados | Σ(yᵢ − ȳ)² | Cuánto varía y en total |
| **SCR** | Suma de cuadrados de la regresión | Σ(ŷᵢ − ȳ)² | La parte que explica la recta |
| **SCE** | Suma de cuadrados del error | Σ(yᵢ − ŷᵢ)² | Lo que la recta no explica |

**STC = SCR + SCE**, y de ahí salen r² = SCR/STC y r = ±√r² (con el signo de b₁).

### Cómo está organizada la página
Como el tema tiene muchas tablas y gráficas, los datos van arriba y debajo hay **cuatro pestañas**.
Solo se ve un capítulo a la vez, y la barra de pestañas se queda fija arriba al bajar:

1. **I · El modelo**: diagrama de dispersión con la recta (botones para ver residuos y bandas de
   confianza), la ecuación, la **lectura del modelo** redactada con los nombres de las variables
   (qué indica el diagrama, interpretación de b₁ y b₀, r²) y la **predicción**. Se pueden pedir
   varios valores a la vez ("1.5, 2") y salen en una tabla con sus intervalos.
2. **II · El cálculo**: la tabla con las mismas columnas de la hoja de Excel de clase. Arriba va
   la fórmula y abajo el nombre de clase ("Xi − prom x", "multiplicación"…). Después viene el
   desarrollo paso a paso.
3. **III · La inferencia**: r, r², r² ajustado y error típico; la tabla ANOVA de la regresión con
   su decisión; y la tabla de coeficientes con prueba t e intervalos.
4. **IV · Supuestos**: un visor con los cuatro supuestos del error a la izquierda (media cero,
   varianza constante, independencia, normalidad). Al tocar uno aparece a la derecha la gráfica
   que lo revisa, con «cómo leerla» y «señal de alerta». Abajo están las tablas de residuos que
   da Excel.

### Supuestos del error y sus gráficas
El modelo supone y = β₀ + β₁x + ε, y que el error ε cumple:

| Supuesto | Gráficas que lo revisan |
|---|---|
| Media cero, E(ε) = 0 | x contra y − ŷ · ŷ contra y − ŷ |
| Varianza constante | ŷ contra y − ŷ · x contra y − ŷ (sin forma de embudo) |
| Independencia | Residuos en el orden de captura (sin rachas ni tendencias) |
| Normalidad | x contra residuales estandarizados (~95 % entre −2 y 2) · probabilidad normal |

- **Residuales estandarizados como Excel:** cada residuo entre la desviación estándar de los
  residuos, s = √(SCE / (n − 1)). Es lo que Excel llama «Residuos estándares».
- **Dos gráficas de probabilidad normal.** «Como Excel» grafica **los valores de y** ordenados
  contra su percentil 100(i − 0.5)/n, igual que *Análisis de datos › Regresión*. «Probabilidad
  normal» grafica **los residuos estandarizados** contra la z que les tocaría en una normal, que es
  la que de verdad revisa el supuesto del error. La página explica la diferencia.

### Colores con significado
En todo el módulo, **cian = lo que explica la recta (SCR)** y **ámbar = el error (SCE)**. La tabla,
las gráficas, la barra de r² y las fórmulas usan la misma convención, así que se leen igual.

### La descomposición de un punto (lo más visual del módulo)
Al tocar un punto de la gráfica o una fila de la tabla, se dibujan tres barras sobre ese punto:

```
yᵢ − ȳ  =  (ŷᵢ − ȳ)  +  (yᵢ − ŷᵢ)
 total     explicado     error
```
Es STC = SCR + SCE vista en un solo dato. Elevando al cuadrado y sumando sobre todos los puntos
se obtienen las tres sumas.

### Detalles que vale la pena contar
- **El "Valor crítico de F" de Excel en español es en realidad el valor p.** Es un error de
  traducción de *Significance F*. La página lo explica y muestra el valor crítico de verdad,
  F(α; 1, n − 2).
- **En regresión simple, t² = F.** La prueba t de la pendiente y la F del ANOVA son la misma
  prueba, por eso sus valores p coinciden.
- **Intervalo de confianza vs. de predicción.** El primero es para el *promedio* de y en x₀; el
  segundo, para *un* caso individual, y por eso es más ancho.
- **Extrapolación.** Si x₀ cae fuera del rango de los datos, la página avisa.
- **Pegar desde Excel.** Acepta 2 columnas (x, y) o 3 (etiqueta, x, y), formatos como `$1,595`,
  e ignora los renglones de "Promedio / sumatoria". Si se copian los encabezados, los usa como
  nombres de las variables: "Gastos en publicidad, x" pasa a ser "Gastos en publicidad", sin la
  marca de la variable. Además vacía las unidades del problema anterior. Si las marcas dicen que
  las columnas vienen al revés, como "Ozono, y | Población, x" en muchos libros, las voltea solo.
- **Casos límite:** menos de 3 datos, todas las x iguales (no hay pendiente) y ajuste perfecto
  (SCE = 0, F = ∞).

> **Verificado contra la actividad de los botes inflables:** b₁ = 638.7561, b₀ = −859.2561,
> r = 0.9148, r² = 0.8369, r² ajustado = 0.8136, error típico = 227.4727, F = 35.92,
> valor p = 0.0005, intervalos de b₀ [−1,704.5293, −13.9829] y de b₁ [386.7443, 890.7679], y
> ŷ(3) = 1,057.01. Todo coincide con Excel.

---

## 🧊 El módulo de Regresión lineal múltiple

Archivos: `src/app/regresion-multiple/page.tsx` (interfaz) y `src/lib/regresionMultiple.ts` (matemáticas)

### La idea en una frase
Lo mismo que la regresión simple, pero con **varias variables x a la vez** (hasta 5):

```
ŷ = b₀ + b₁x₁ + b₂x₂ + … + bₖxₖ
```

Con dos variables x, en lugar de una recta se ajusta un **plano**. El criterio no cambia: los
coeficientes son los que hacen más chica la suma de los errores al cuadrado.

### Cómo se calcula (con matrices, como en el libro)
```
b = (XᵀX)⁻¹ Xᵀy
```
1. **X** lleva una columna de unos (para b₀) y una columna por variable; **y** es la columna de y.
2. **XᵀX** y **Xᵀy** son puras sumas: n, Σx₁, Σx₁², Σx₁x₂, Σy, Σx₁y…
3. Escribir XᵀX·b = Xᵀy renglón por renglón da las **ecuaciones normales** (otra forma de
   resolverlo, la página también las muestra).
4. **(XᵀX)⁻¹** se saca por Gauss-Jordan. Su diagonal (c₀₀, c₁₁, …) da después el error típico de
   cada coeficiente: s_bⱼ = s·√cⱼⱼ.
5. **b** es el producto de la inversa por Xᵀy.

Cada paso dice qué función de Excel lo hace: `MMULT`, `TRANSPONER` y `MINVERSA`.

> **Detalle técnico:** antes de invertir, XᵀX se escala para que su diagonal valga 1. Así una
> variable en miles y otra en décimas no confunden la detección de una matriz sin inversa.

### Cómo está organizada la página
Las mismas cuatro pestañas que la regresión simple:

| Pestaña | Qué tiene |
|---|---|
| **I · El modelo** | Plano en 3D que se puede girar (con 2 variables) o y contra ŷ (con 1, 3 o más), ecuación, lectura con «manteniendo constante», predicción con intervalos |
| **II · El cálculo** | Las matrices paso a paso y la tabla de ajuste con STC, SCR y SCE |
| **III · La inferencia** | R² y R² ajustado, prueba F global, prueba t de cada variable, conclusión y multicolinealidad |
| **IV · Supuestos** | El mismo visor de supuestos, con ŷ contra residuos como gráfica principal y una gráfica de residuos por cada x |

### Lo nuevo respecto a la regresión simple
- **«Manteniendo constante».** Cada bⱼ se interpreta con las demás variables fijas: *«Por cada
  milla adicional, el tiempo estimado aumenta 0.0611 horas, manteniendo constante el número de
  entregas»*.
- **R² ajustado.** Agregar una variable siempre sube R², aunque no sirva. R² ajustado le cobra un
  grado de libertad a cada variable: R²aj = 1 − (1 − R²)(n − 1)/(n − k − 1).
- **Grados de libertad:** regresión k, error n − k − 1, total n − 1.
- **Dos pruebas distintas.** La **F global** dice si *al menos una* variable sirve
  (H₀: β₁ = β₂ = … = 0). La **t de cada coeficiente** dice cuál sirve, con las demás dentro del
  modelo. Ya no se cumple t² = F.
- **Multicolinealidad.** Si dos x están muy correlacionadas, el modelo no puede separar sus efectos.
  La página muestra la matriz de correlación entre las x y el **VIF** = 1/(1 − R²ⱼ) de cada una
  (más de 5: cuidado; más de 10: grave). Si la F sale significativa pero ninguna t, lo señala como
  el síntoma típico.
- **Extrapolación oculta.** Aunque cada x₀ esté dentro de su rango, la combinación puede no
  parecerse a ningún dato. Se detecta con h = x₀ᵀ(XᵀX)⁻¹x₀: si es mayor que la de todos los datos,
  la página avisa.
- **Pegar desde Excel con varias columnas.** Si los encabezados terminan en `y`, `x1`, `x2`…, cada
  columna se acomoda sola. Si no, cada columna tiene un selector **y / x / omitir**. Una primera
  columna 1, 2, 3… («Semana», «Viaje») se reconoce como numeración y se usa como etiqueta.

> **Verificado** con el ejemplo de Butler Trucking (Anderson, Sweeney y Williams):
> ŷ = −0.8687 + 0.0611x₁ + 0.9234x₂, R² = 0.9038, R² ajustado = 0.8763, F = 32.88, s = 0.5731,
> t de b₁ = 6.18 y de b₂ = 4.18. Todo coincide con numpy. Con una sola x da exactamente lo mismo
> que el módulo de regresión simple.

---

## 📚 El módulo de Problemas

Archivo: `src/app/problemas/page.tsx`

### Estructura
Un array `problemas` con 10 objetos:
```ts
{
  n: 1,
  titulo: "Calificaciones de un examen",
  enunciado: "...",
  datos: "μ = 70, σ = 10, x = 85",
  respuesta: "P(X < 85) ≈ 0.9332",
  respuestaTex: "..." // opcional, fórmula en LaTeX
}
```

### Funcionalidad
- Botón **"Ver respuesta"** que esconde/muestra el resultado (usa `useState` con un objeto).
- El ícono cambia entre 👁️ y 👁️‍🗨️.

> Actualmente solo el problema 1 está listo. Los otros 9 son placeholders — los definiremos juntos.

---

## 🎨 Sobre el diseño

### Tema oscuro profesional
Todos los colores están centralizados en `globals.css` como **variables CSS**:

```css
--background: #0a0a0f;  /* fondo casi negro */
--surface: #111118;     /* tarjetas */
--border: #24242e;      /* bordes sutiles */
--accent: #7c5cff;      /* violeta — color principal */
--accent-2: #22d3ee;    /* cian — color secundario */
--muted: #8b8b97;       /* texto secundario */
```

Cambiar un color aquí lo cambia en TODA la app.

### Truco visual: bordes con gradiente
La clase `.card-gradient` usa dos backgrounds apilados para crear un borde con gradiente (morado → cian → transparente). Es lo que le da ese look "pro" a las tarjetas.

### Iconos
`lucide-react` — es la misma librería que usan Vercel, Linear y muchas apps modernas.

---

## 🚀 Cómo correr el proyecto

En la terminal (desde `C:\ProyectoProbabilidad`):

```bash
npm run dev       # modo desarrollo (con hot reload)
npm run build     # compila para producción
npm run start     # corre la versión compilada
``` 

Abre: `http://localhost:3000`

---

## 📝 Para la exposición — qué destacar

1. **Es dinámica**: cualquier valor que meta el profesor funciona en el momento.
2. **Muestra el paso a paso**: no es una caja negra, ves cada cuenta.
3. **Fórmulas matemáticamente correctas** (LaTeX vía KaTeX).
4. **Gráficas interactivas** (hover, zoom con Plotly).
5. **Aproximaciones numéricas probadas** (Φ con Abramowitz-Stegun, 7 decimales de precisión).
6. **Código limpio y separado**: matemáticas en `/lib`, interfaz en `/app`, componentes reutilizables en `/components`.

---

## ❓ Si algo no entiendes

Pregúntame en cualquier momento, especialmente antes de la exposición. Te puedo:
- Explicar cualquier función más a fondo
- Hacer un "ensayo" de la exposición donde yo hago de profesor
- Agregar comentarios línea por línea en el código que más te cueste
