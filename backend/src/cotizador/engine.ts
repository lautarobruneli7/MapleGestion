/**
 * Motor del cotizador automático por costos (impresión en pliegos: offset y digital).
 *
 * Pasos:
 * 1. Imposición: cuántas piezas (poses) entran en el pliego de máquina, descontando pinza y márgenes.
 * 2. Corte: cuántos pliegos de máquina salen de cada hoja del papel comprado.
 * 3. Pliegos necesarios por cantidad + demasía (hojas de arranque por pasada y % de tiraje).
 * 4. Costos por rubro: materiales, impresión (tiempo de máquina, clicks, chapas), procesos y extras.
 * 5. Márgenes del tipo de cotización por rubro y margen general.
 * Es una función pura: recibe los recursos ya leídos y no toca la base.
 */

export type Machine = {
  id: number;
  name: string;
  type: string;
  costPerHour: number;
  costPerClick: number;
  setupMinutes: number;
  speedPerHour: number;
  colors: number;
  maxSheetWidthMm: number | null;
  maxSheetHeightMm: number | null;
};
export type Paper = {
  id: number;
  name: string;
  widthMm: number | null;
  heightMm: number | null;
  unitCost: number;
  currency: "ARS" | "USD";
  unit: string;
};
export type Supply = {
  id: number;
  name: string;
  unitCost: number;
  currency: "ARS" | "USD";
};
export type Margins = {
  materials: number;
  printing: number;
  processes: number;
  extras: number;
  general: number;
};

export type ProcessInput = {
  name: string;
  /** Recurso que hace el trabajo: máquina o área (costo por hora). Sin recurso solo cuentan los costos fijos/por unidad. */
  machine?: { name: string; costPerHour: number } | null;
  setupMinutes: number;
  /** Rendimiento por hora y sobre qué se mide. */
  perHour: number;
  basis: "pliegos" | "unidades";
  fixedCost: number;
  /** Costo por unidad (p. ej. un servicio tercerizado). */
  unitCost: number;
};

export type QuoterInput = {
  quantities: number[];
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  gripperMm: number;
  marginMm: number;
  colorsFront: number;
  colorsBack: number;
  machine: Machine;
  paper: Paper;
  /** Si hay troquel, sus poses por pliego reemplazan la imposición calculada. */
  dieUnitsPerSheet?: number | null;
  setupSheetsPerPass: number;
  wastePct: number;
  plate?: Supply | null;
  processes: ProcessInput[];
  extras: { name: string; cost: number }[];
  margins: Margins;
  usdRate: number;
  currency: "ARS" | "USD";
};

export type Line = {
  group: "materiales" | "impresion" | "procesos" | "extras";
  concept: string;
  detail: string;
  cost: number;
  marginPct: number;
  price: number;
};
export type QuantityResult = {
  quantity: number;
  sheets: number;
  machineSheets: number;
  netMachineSheets: number;
  wasteSheets: number;
  printMinutes: number;
  lines: Line[];
  cost: number;
  price: number;
  generalMarginPct: number;
  total: number;
  unitPrice: number;
};
export type QuoterResult = {
  imposition: {
    sheetWidthMm: number;
    sheetHeightMm: number;
    poses: number;
    rotated: boolean;
    machineSheetsPerPaperSheet: number;
    passes: number;
  };
  results: QuantityResult[];
  warnings: string[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Cuántos rectángulos w×h entran en W×H, probando las dos orientaciones. */
export function fit(W: number, H: number, w: number, h: number) {
  if (w <= 0 || h <= 0 || W <= 0 || H <= 0) return { count: 0, rotated: false };
  const normal = Math.floor(W / w) * Math.floor(H / h);
  const rotated = Math.floor(W / h) * Math.floor(H / w);
  return rotated > normal
    ? { count: rotated, rotated: true }
    : { count: normal, rotated: false };
}

export function computeQuote(i: QuoterInput): QuoterResult {
  const warnings: string[] = [];
  const toCur = (amount: number, from: "ARS" | "USD") => {
    if (from === i.currency) return amount;
    return from === "USD" ? amount * i.usdRate : amount / i.usdRate;
  };

  // Corte de la hoja de papel en pliegos de máquina: se prueban las divisiones de la hoja (1×1, 1×2, 2×2…)
  // que entran en el formato máximo de la máquina; después se queda con la más barata.
  const pw = i.paper.widthMm ?? 0;
  const ph = i.paper.heightMm ?? 0;
  const mw = i.machine.maxSheetWidthMm ?? 0;
  const mh = i.machine.maxSheetHeightMm ?? 0;
  const pieceW = i.widthMm + 2 * i.bleedMm;
  const pieceH = i.heightMm + 2 * i.bleedMm;
  const posesOn = (w: number, h: number) =>
    fit(w - 2 * i.marginMm, h - i.gripperMm - i.marginMm, pieceW, pieceH);
  const fitsMachine = (w: number, h: number) =>
    !mw || !mh || (w <= mw && h <= mh) || (h <= mw && w <= mh);
  type Cut = {
    sw: number;
    sh: number;
    per: number;
    poses: { count: number; rotated: boolean };
  };
  const cuts: Cut[] = [];
  if (!pw || !ph) {
    warnings.push(
      "El papel no tiene medidas: se toma el formato máximo de la máquina como pliego.",
    );
    cuts.push({ sw: mw, sh: mh, per: 1, poses: posesOn(mw, mh) });
  } else {
    for (let a = 1; a <= 8; a++) {
      for (let b = 1; b <= 8; b++) {
        const w = Math.floor(pw / a);
        const h = Math.floor(ph / b);
        if (!fitsMachine(w, h)) continue;
        // Se prueba el pliego en las dos orientaciones de entrada a la máquina.
        const o1 = posesOn(w, h);
        const o2 = posesOn(h, w);
        const poses = o2.count > o1.count && fitsMachine(h, w) ? o2 : o1;
        if (poses.count > 0 || i.dieUnitsPerSheet)
          cuts.push({ sw: w, sh: h, per: a * b, poses });
      }
    }
    if (!cuts.length) {
      warnings.push(
        "La pieza no entra en ningún pliego que se pueda cortar de esa hoja para esta máquina.",
      );
      cuts.push({
        sw: pw,
        sh: ph,
        per: 1,
        poses: { count: 0, rotated: false },
      });
    }
  }

  // Pasadas: cada cara con color es una pasada por cada grupo de colores que admite la máquina.
  const perPass = Math.max(1, i.machine.colors || 1);
  const sidePasses = (c: number) => (c > 0 ? Math.ceil(c / perPass) : 0);
  const passes = sidePasses(i.colorsFront) + sidePasses(i.colorsBack);
  const sides = (i.colorsFront > 0 ? 1 : 0) + (i.colorsBack > 0 ? 1 : 0);
  if (!i.machine.speedPerHour)
    warnings.push(
      `La máquina ${i.machine.name} no tiene velocidad cargada: no se calcula el tiempo de tiraje.`,
    );

  /** Calcula todas las cantidades con un corte dado. */
  const run = (cut: Cut) => {
    const { sw, sh, per: machineSheetsPerPaperSheet } = cut;
    const poses =
      i.dieUnitsPerSheet && i.dieUnitsPerSheet > 0
        ? i.dieUnitsPerSheet
        : cut.poses.count;
    const results = i.quantities.map((quantity): QuantityResult => {
      const lines: Line[] = [];
      const add = (
        group: Line["group"],
        concept: string,
        detail: string,
        cost: number,
      ) => {
        const marginPct = {
          materiales: i.margins.materials,
          impresion: i.margins.printing,
          procesos: i.margins.processes,
          extras: i.margins.extras,
        }[group];
        lines.push({
          group,
          concept,
          detail,
          cost: r2(cost),
          marginPct,
          price: r2(cost * (1 + marginPct / 100)),
        });
      };

      const net = poses ? Math.ceil(quantity / poses) : 0;
      const waste =
        passes * i.setupSheetsPerPass + Math.ceil((net * i.wastePct) / 100);
      const machineSheets = net + waste;
      const sheets = Math.ceil(machineSheets / machineSheetsPerPaperSheet);

      add(
        "materiales",
        i.paper.name,
        `${sheets} hojas (${machineSheets} pliegos de ${sw}×${sh} mm, ${machineSheetsPerPaperSheet} por hoja)`,
        sheets * toCur(i.paper.unitCost, i.paper.currency),
      );
      if (i.plate && i.machine.type === "offset") {
        const plates = i.colorsFront + i.colorsBack;
        add(
          "materiales",
          i.plate.name,
          `${plates} chapas`,
          plates * toCur(i.plate.unitCost, i.plate.currency),
        );
      }

      const runMinutes = i.machine.speedPerHour
        ? (machineSheets * passes * 60) / i.machine.speedPerHour
        : 0;
      const printMinutes = passes * i.machine.setupMinutes + runMinutes;
      add(
        "impresion",
        i.machine.name,
        `${passes} pasada(s): ${Math.round(passes * i.machine.setupMinutes)} min de preparación + ${Math.round(runMinutes)} min de tiraje`,
        (printMinutes / 60) * i.machine.costPerHour,
      );
      if (i.machine.costPerClick > 0) {
        const clicks = machineSheets * sides;
        add(
          "impresion",
          "Clicks / pasadas",
          `${clicks} clicks`,
          clicks * i.machine.costPerClick,
        );
      }

      for (const p of i.processes) {
        const base = p.basis === "pliegos" ? machineSheets : quantity;
        const minutes =
          p.setupMinutes + (p.perHour > 0 ? (base * 60) / p.perHour : 0);
        const timeCost = p.machine ? (minutes / 60) * p.machine.costPerHour : 0;
        const parts = [
          p.machine ? `${p.machine.name}: ${Math.round(minutes)} min` : "",
          p.unitCost ? `${base} × ${r2(p.unitCost)}` : "",
          p.fixedCost ? `fijo ${r2(p.fixedCost)}` : "",
        ].filter(Boolean);
        add(
          "procesos",
          p.name,
          parts.join(" + ") || "sin costo",
          timeCost + base * p.unitCost + p.fixedCost,
        );
      }
      for (const e of i.extras) add("extras", e.name, "costo fijo", e.cost);

      const cost = r2(lines.reduce((s, l) => s + l.cost, 0));
      const price = r2(lines.reduce((s, l) => s + l.price, 0));
      const total = r2(price * (1 + i.margins.general / 100));
      return {
        quantity,
        sheets,
        machineSheets,
        netMachineSheets: net,
        wasteSheets: waste,
        printMinutes: Math.round(printMinutes),
        lines,
        cost,
        price,
        generalMarginPct: i.margins.general,
        total,
        unitPrice: quantity
          ? Math.round((total / quantity) * 10000) / 10000
          : 0,
      };
    });

    return {
      imposition: {
        sheetWidthMm: sw,
        sheetHeightMm: sh,
        poses,
        rotated: cut.poses.rotated,
        machineSheetsPerPaperSheet,
        passes,
      },
      results,
    };
  };

  // Se elige el corte más barato sumando todas las cantidades (papel contra tiempo de máquina).
  const options = cuts.map(run);
  const sum = (o: (typeof options)[number]) =>
    o.results.reduce((s, r) => s + r.total, 0);
  const best = options.reduce((a, b) => (sum(b) < sum(a) ? b : a));
  if (best.imposition.poses === 0 && !warnings.length)
    warnings.push("La pieza no entra en el pliego de la máquina elegida.");
  return { ...best, warnings };
}
