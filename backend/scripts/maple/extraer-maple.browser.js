/*
 * Extractor de datos de Maple (solo lectura).
 *
 * Se ejecuta en la consola del navegador, dentro de una pestaña de Maple con la sesión iniciada.
 * Usa el token de la propia sesión del usuario (localStorage) y SOLO hace pedidos GET a los listados.
 * Pide de a 500 filas con una pausa entre pedidos para no cargar el servicio.
 * Por cada entidad descarga uno o más archivos `maple-<entidad>[-parteN].json` con:
 *   { entidad, endpoint, total, extraidoUtc, filas: [...] }
 * Los archivos contienen datos reales del negocio: van a backend/data/maple-export/ (ignorada por git).
 *
 * Uso: pegar el archivo en la consola y luego `await extraerMaple()` o `await extraerMaple(['clientes'])`.
 */
(function () {
  const ENTIDADES = {
    formasPago: 'CRM/Configuracion/FormasPago/',
    vendedores: 'CRM/Vendedores',
    clientes: 'CRM/Clientes',
    productos: 'CRM/Productos',
    presupuestos: 'CRM/Oportunidades',
    ordenes: 'CRM/Pedidos',
    sectores: 'ERP/Recursos/Sectores',
    areas: 'ERP/Recursos/Areas',
    maquinas: 'ERP/Recursos/Maquinas',
    proveedores: 'ERP/Proveedores',
    depositos: 'ERP/Inventario/Depositos',
    materiales: 'ERP/Inventario/Materiales',
    presentacionesMaterial: 'ERP/Inventario/Materiales/Presentaciones',
    insumos: 'ERP/Inventario/Insumos',
    presentacionesInsumo: 'ERP/Inventario/Insumos/Presentaciones',
    stockMateriales: 'ERP/Inventario/Stocks',
    sobrantes: 'ERP/Inventario/Sobrantes',
    recursos: 'ERP/Produccion/RecursosProductivos',
    lotesInsumo: 'ERP/Inventario/Insumos/Lotes',
    troqueles: 'ERP/Inventario/Troqueles',
    entregas: 'ERP/Expedicion/Ordenes',
    suministros: 'ERP/Suministros',
    tickets: 'ERP/Produccion/Tickets',
    sesiones: 'ERP/Produccion/Sesiones',
  };
  const FILAS_POR_PEDIDO = 500;
  const PAUSA_MS = 700;
  const FILAS_POR_ARCHIVO = 50000;
  // Arrays anidados que no se usan (o se extraen por separado) y engordan mucho los archivos.
  const DESCARTAR = new Set(['Sesiones', 'Suministros', 'Previews', 'Pdf', 'Activity', 'Hermanos']);

  const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

  /** Reduce un objeto anidado a su referencia (Id + datos identificatorios) para achicar el archivo. */
  function referencia(o, nivel) {
    if (o === null || typeof o !== 'object') return o;
    if (Array.isArray(o)) return o.map((x) => referencia(x, nivel));
    if (o.Id !== undefined && nivel >= 2) {
      const r = { Id: o.Id };
      for (const k of ['Nombre', 'Tipo', 'Email']) if (o[k] !== undefined) r[k] = o[k];
      if (o.Sector) r.Sector = referencia(o.Sector, nivel + 1);
      return r;
    }
    const r = {};
    for (const [k, v] of Object.entries(o)) {
      if (DESCARTAR.has(k)) continue;
      r[k] = v !== null && typeof v === 'object' ? referencia(v, nivel + 1) : v;
    }
    return r;
  }

  function descargar(nombre, datos) {
    const blob = new Blob([JSON.stringify(datos)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  async function get(path, token) {
    for (let intento = 1; ; intento++) {
      const r = await fetch('/api/' + path, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
      if (r.ok) return r.json();
      if (intento >= 4 || r.status === 401 || r.status === 403 || r.status === 404) throw new Error(`GET ${path} → ${r.status}`);
      await pausa(3000 * intento);
    }
  }

  async function extraerEntidad(nombre, endpoint, token, progreso) {
    const sep = endpoint.includes('?') ? '&' : '?';
    let filas = [];
    let total = null;
    let parte = 1;
    const guardar = (final) => {
      const sufijo = parte > 1 || !final ? `-parte${parte}` : '';
      descargar(`maple-${nombre}${sufijo}.json`, { entidad: nombre, endpoint, total, parte, extraidoUtc: new Date().toISOString(), filas });
      parte++;
      filas = [];
    };
    for (let index = 0; ; index++) {
      const b = await get(`${endpoint}${sep}p.index=${index}&p.rows=${FILAS_POR_PEDIDO}`, token);
      const lote = Array.isArray(b.Result) ? b.Result : [];
      if (total === null) total = b.Info ? b.Info.RowCount : lote.length;
      filas.push(...lote.map((f) => referencia(f, 1)));
      progreso[nombre] = { leidas: index * FILAS_POR_PEDIDO + lote.length, total };
      if (filas.length >= FILAS_POR_ARCHIVO) guardar(false);
      if (lote.length < FILAS_POR_PEDIDO || !b.Info) break;
      await pausa(PAUSA_MS);
    }
    if (filas.length || parte === 1) guardar(true);
    return total;
  }

  window.extraerMaple = async function (solo) {
    const auth = JSON.parse(localStorage.getItem('ls.authorizationData') || 'null');
    if (!auth || !auth.token) throw new Error('No hay sesión de Maple iniciada en esta pestaña');
    const progreso = (window.__progresoMaple = {});
    const nombres = solo && solo.length ? solo : Object.keys(ENTIDADES);
    for (const n of nombres) {
      try {
        await extraerEntidad(n, ENTIDADES[n], auth.token, progreso);
        progreso[n].ok = true;
      } catch (e) {
        progreso[n] = { ...(progreso[n] || {}), error: String(e.message || e) };
      }
      await pausa(PAUSA_MS);
    }
    return progreso;
  };
  /**
   * Detalle de cotizaciones (cantidad, precio y estado de cada una) de los presupuestos indicados.
   * El listado general solo trae un resumen; se usa para los presupuestos con varias cantidades.
   * Descarga `maple-cotizaciones.json` con { filas: [{ Oportunidad, Presupuestos: [...] }] }.
   */
  window.extraerCotizaciones = async function (ids) {
    const auth = JSON.parse(localStorage.getItem('ls.authorizationData') || 'null');
    if (!auth || !auth.token) throw new Error('No hay sesión de Maple iniciada en esta pestaña');
    const progreso = (window.__progresoCotizaciones = { leidas: 0, total: ids.length, errores: [] });
    const filas = [];
    for (const id of ids) {
      try {
        const o = await get(`CRM/Oportunidades/${id}`, auth.token);
        filas.push({
          Oportunidad: id,
          Presupuestos: (o.Presupuestos || []).map((p) => ({
            Id: p.Id, CreadoUtc: p.CreadoUtc, Cantidad: p.Cantidad, Estado: p.Estado, Vencido: p.Vencido,
            IdPedido: p.IdPedido, Creador: p.Creador ? { Id: p.Creador.Id } : null,
            Precio: p.Precio ? { Moneda: p.Precio.Moneda, Monto: p.Precio.Monto, PorcentajeIVA: p.Precio.PorcentajeIVA, Excento: p.Precio.Excento } : null,
          })),
        });
      } catch (e) {
        progreso.errores.push(id);
      }
      progreso.leidas++;
      await pausa(PAUSA_MS);
    }
    descargar('maple-cotizaciones.json', { entidad: 'cotizaciones', endpoint: 'CRM/Oportunidades/{id}', total: ids.length, parte: 1, extraidoUtc: new Date().toISOString(), filas });
    progreso.fin = true;
    return progreso;
  };
})();
