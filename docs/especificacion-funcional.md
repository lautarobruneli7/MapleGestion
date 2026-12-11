# Especificación funcional (v0.1)

Documento vivo con lo que tiene que cubrir el sistema propio. Sale del relevamiento del sistema
actual hecho con un usuario legítimo, en modo solo lectura (navegación y consultas GET que hace
el propio frontend). Describe funcionalidad y datos; no copia código, textos ni diseño.

Cada punto lleva una marca de evidencia:

- **[O]** observado en pantalla o en una respuesta de la API.
- **[B]** derivado del análisis estático de los bundles del frontend (REA + búsqueda en el código).
- **[I]** inferido; hay que confirmarlo.

## 1. Qué es el sistema actual

- ERP + CRM vertical para **imprenta / gráfica** (offset, digital, troquelado, bobinas, cartelería). [O][B]
- SPA web en AngularJS con UI-Router, Angular Material y SignalR para actualizaciones en tiempo real;
  API REST en `/api` y `/api/v2`, autenticación con token Bearer guardado en el navegador. [B]
- Multimoneda: moneda local y extranjera configurables (ARS, USD, UYU, etc.). IVA por producto (21 % visto). [O][B]
- Versión relevada: 1.3.221-hotfix-2. [O]

## 2. Usuarios, roles y trabajo diario

- Un usuario puede tener varios **perfiles de cargo** (ej. Jefe de Administración, Vendedor, Jefe de Ventas)
  y alterna entre ellos desde la pantalla de inicio. [O]
- Perfil de cargo: nombre, tipo (`Operativo` / `Supervisor`), a quién responde, costo por hora, prioridad. [O][B]
- **Mi trabajo** (pantalla de inicio): lista de "tareas habituales" del perfil activo, cada una con estado
  (ej. Habilitada), botón para empezar, feed de comentarios, imágenes y adjuntos. [O]
- **Sesiones de trabajo**: el usuario inicia/cierra sesiones sobre una tarea o ticket; se mide el tiempo
  (contador en la barra inferior, "última sesión"). Hay vista de "mis sesiones" y de sesiones de todos para supervisión. [O][B]
- Tareas persistentes (recurrentes o puntuales): estados `Deshabilitada, Habilitada, Activa, Pausada, Finalizada, Anulada`. [B]
- Notificaciones, recordatorios/alarmas y búsqueda global en la barra superior. [O]

## 3. Módulos

### 3.1 Comercial (CRM)

Menú: Presupuestos, Plantillas, Envíos de cotizaciones, Clientes, Comisionistas, Comisiones, Productos, Ajustes. [O]

**Clientes** [O]
- Tipo: `Contacto` (persona) o `Empresa`; una empresa tiene representantes/contactos.
- Campos: nombre, razón social, documento (tipo + número), móvil, fijo, email, vendedor asignado,
  estado, categorías, fecha de alta, monto vendido y monto denegado (acumulados).
- Origen del cliente: Vendedor, Meta, LinkedIn, Email, TikTok, Recomendación, Otros, Web. [B]

**Oportunidad / Presupuesto** (el menú "Presupuestos" lista oportunidades) [O]
- Listado: número, fecha y hora, estado, iniciales del vendedor, cliente (y contacto), producto,
  precio con o sin IVA ("precio sin definir" si no se cotizó). Filtro por fecha (por defecto último mes),
  excluye plantillas y duplicadas, paginado de a 25. Indicador de pendientes y estadísticas por estado.
- Campos: cliente, representante, creador, responsable, producto, estado, motivo de rechazo,
  referencia, notas, si es plantilla, pedido generado, pedido anulado y motivo, precio, costos,
  cantidad promedio, fecha de aprobación.
- Estados de la oportunidad: `Pendiente, Enviada, Aprobada, Cancelada, Denegada`. [B]
- Una oportunidad tiene **varias cotizaciones** (variantes por cantidad). Cada una: cantidad, precio
  (moneda, monto, IVA, exento, tipo de cotización, manipulador), referencia, duplicada de, creador,
  pedido asociado, vencida. [O]
- Estados de la cotización: `Borrador, Pendiente, Cotizado, Enviado, Aprobado, Denegado, Omitido, Vencido`. [B]
- Las estadísticas suman montos por estado en moneda local y extranjera. [B]

**Cotizador** [B][I]
- El precio surge de un cálculo con materias primas, impresión, procesos y extras, usando máquinas,
  materiales, tintas, troqueles y parámetros. Cada **tipo de cotización** define márgenes de utilidad
  por rubro (materias primas, impresión, procesos, extras) y uno general. [O]
- Hay endpoints para obtener precio, modificarlo a mano, rango mín/máx y parámetros. [B]
- Es la parte más compleja; requiere relevamiento específico (pantalla de cotización).

**Envíos de cotizaciones** [O][B]
- Email al cliente con asunto, destinatarios, representante, usuario, vencimiento.
- Estados: `No respondido, Incompleto, Respondido, Avisado, Vencido`. Vencimientos configurables.

**Productos** [O]
- Nombre, estado, tipo, comentarios, IVA / exento, categorías, configuración de formato
  (etiqueta, desplegado, base y altura calculadas), configuración de cantidad y caras.

**Ajustes comerciales** [O]
- Formas de pago: nombre, recargo fijo (moneda local y extranjera), recargo %, habilitada, por defecto.
- Tipos de cotización (ver arriba), motivos de rechazo, comisionistas, moneda, vencimiento de envíos.
- Vendedores: nombre, email, supervisor, sustituto, habilitado, por defecto para contacto/empresa.
- Comisiones de vendedores y comisionistas externos.

### 3.2 Producción

Menú: Órdenes, Sectores, Actividades. [O]

**Órdenes (pedidos)** [O]
- Se generan al aprobar una cotización. Campos: referencia, producto, cliente, cantidad, precio,
  creador, oportunidad/presupuesto/cotización de origen, solicitud de entrega (fecha o días),
  prioritario, pausado, sin archivos, estado de archivos, terminados, entregados, fecha terminado,
  tiempo restante hasta la entrega.
- Estados: `En espera, Archivos recibidos, Pendiente, Diseño a confirmar, Archivo OK, En producción,
  Terminado, Entregado, Anulado`. [B]
- Exportación a Excel. [B]

**Tickets de taller** (unidades de trabajo por máquina/sector) [B]
- Estados: `En cola, Pendiente, Activo, Pausado, Terminado, Anulado`.
- Tickets internos y tercerizados; orden de prioridad reordenable.

**Planificación** [O][B]
- Por sectores y por operario; panel de trabajo del operario y vista de supervisor.
- Detección de máquinas ocupadas y tareas solapadas.

**Tipos de proceso** [B]
- Procesos genéricos con parámetros tipados, reglas y "usabilidad"; definen las actividades del taller.

### 3.3 Recursos productivos [O][B]
- **Áreas**: nombre, sector, costo por hora, habilitada.
- **Máquinas**: nombre, tipo, sector, costo por hora, rango de espesor (mm), habilitada.
  Tipos: impresoras offset, impresoras digitales, filmadoras, guillotinas, troqueladoras, de pliego,
  lineales, de cotizador, variables.
- Troqueles (formas, encastre, fibra sugerida, orientación), cilindros, esquemas de armado, colores,
  sistemas de impresión.

### 3.4 Stock, materiales e insumos [O][B]
- Stock de materiales (hojas y bobinas), insumos y otros artículos; depósitos; lotes; sobrantes.
- Materiales (sustratos) con presentaciones; calculadora de corte.
- Insumos: nombre, unidad, tipo, categorías; tintas directas y compuestas, barnices, chapas.
- **Suministros** (pedido de material para una orden): estados `Pendiente, Sin stock, Pedido,
  Confirmado, Consumido, Parcialmente consumido, Anulado`.
- Proveedores: nombre, razón social, documento, teléfonos, dirección, email, sector.

### 3.5 Calidad [B]
- Incidentes: tipo, clasificación, partes interesadas, responsable, estados `Pendiente, Análisis,
  Ejecución, Verificación, Cerrado, No procedente`.
- Reclamos a proveedores: `Pendiente, Revisado, Enviado, Respondido, Verificando acciones, Cerrado`.

### 3.6 Expedición [O][B]
- Entregas y ruta de entrega. Estados de la orden de expedición: `Sin confirmar, Pendiente,
  Coordinada, Facturada, En tránsito, Entregada`. Packing y etiquetas.
- Facturas vinculadas a la entrega (integración con facturación) e IVA configurable.

### 3.7 Sistema [B]
- Usuarios, API keys e integraciones, archivos y auditoría, telemetría, estado del sistema,
  configuración global, comentarios y feeds sobre cualquier entidad.

## 4. Convenciones de la API actual (referencia, no a copiar)

- Listados con filtros `f.<campo>` y paginado `p.index` / `p.rows`; respuesta `{ Result: [...], Info: { RowCount } }`. [O]
- Montos como `{ Moneda, Monto }`; documentos como `{ Tipo, Contenido }`. [O]

## 5. Propuesta de alcance para el sistema propio (a validar)

1. **MVP comercial**: clientes y contactos, productos, oportunidades con varias cotizaciones y precio
   manual, estados, aprobación que genera la orden, envío por email.
2. **Órdenes y producción**: estados de la orden, tickets por sector/máquina, panel del operario
   con sesiones de tiempo.
3. **Stock y suministros**.
4. **Cotizador automático** por costos (máquinas, materiales, procesos, márgenes).
5. Calidad, expedición, comisiones.

## 6. Pendientes / incógnitas

- Pantalla de cotización y fórmulas del cotizador (requiere relevamiento dedicado).
- Qué módulos usa realmente la empresa y cuáles se pueden dejar afuera.
- Integración de facturación (con qué sistema fiscal).
- Permisos finos por perfil.
