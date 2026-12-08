# Feature Specification: NetPack, envío y rastreo de encomiendas

**Feature Branch**: `001-netpack-encomiendas`

**Created**: 2026-12-07

**Status**: Draft

**Input**: User description: "Sistema NetPack de envío y rastreo de encomiendas, completo según el
prototipo aprobado: rastreo público, acceso del personal con roles (administración, atención por
agencia, chofer por vehículo), registro de encomiendas, llegadas y salidas, entregas, pagos con
Plin/Yape/Interbank, pantalla del chofer y administración de usuarios, agencias, vehículos y
tarifas. Agencias iniciales: Huamanga, Pisco, Lima Centro y Huancayo. Tema claro y oscuro,
español de Perú, todo en Cloudflare gratis."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Registrar una encomienda en ventanilla (Priority: P1)

Rosa atiende la ventanilla de la agencia Huamanga. Un cliente trae una caja para Lima Centro.
Rosa registra remitente y destinatario (nombre, DNI, teléfono), el paquete (tipo, peso y
descripción), el destino y la ruta. El sistema calcula el flete, Rosa cobra en ventanilla o lo
deja como contraentrega, y el sistema emite una guía NPK-2026-0152 con su etiqueta y QR.

**Why this priority**: sin guías registradas no existe nada que rastrear, despachar ni entregar.

**Independent Test**: iniciar sesión como atención, registrar una encomienda completa y comprobar
que aparece en "Últimas encomiendas" con su código, flete y estado "Registrada".

**Acceptance Scenarios**:

1. **Given** una sesión de atención en Huamanga, **When** registra una caja de 4.5 kg a Lima
   Centro pagada en efectivo, **Then** se crea una guía con código correlativo del año, flete
   calculado por la tarifa vigente, pago "Pagado" y estado "Registrada en origen".
2. **Given** el mismo registro, **When** elige contraentrega, **Then** la guía queda con pago
   "Pendiente, contraentrega" y el monto a cobrar en destino.
3. **Given** un DNI con menos de 8 dígitos, **When** intenta continuar, **Then** el sistema
   indica el campo con error y no avanza.
4. **Given** una guía registrada, **When** pide la etiqueta, **Then** ve una etiqueta imprimible
   con código, QR del rastreo, origen, destino, iniciales del destinatario y peso.

---

### User Story 2 - Rastrear una encomienda sin cuenta (Priority: P1)

Un cliente escribe el código de su guía en la portada y ve dónde está su paquete: línea de
tiempo, mapa con origen, parada actual y destino, estado del pago y qué llevar para recogerlo.

**Why this priority**: es lo que el público usa a diario y reduce las llamadas a la agencia.

**Independent Test**: buscar un código existente y uno inexistente desde la portada sin iniciar
sesión.

**Acceptance Scenarios**:

1. **Given** una guía en parada intermedia en Pisco, **When** el cliente la busca, **Then** ve
   cada evento con agencia y hora, el mapa marca Huamanga, Pisco y Lima Centro, y los nombres
   aparecen solo como iniciales.
2. **Given** un código que no existe, **When** lo busca, **Then** ve "No encontramos esa guía.
   Revisa el código impreso en tu comprobante." sin revelar nada más.
3. **Given** cualquier guía, **When** se muestra en público, **Then** no aparecen DNI, teléfonos
   ni nombres completos.

---

### User Story 3 - Despachar y recibir en cada agencia (Priority: P1)

En la agencia de origen, atención despacha las guías asignándoles un vehículo. Cuando un
vehículo llega a una agencia, atención escanea o escribe cada guía: las que siguen viaje quedan
como "parada intermedia" y las que se quedan, como "en agencia destino". Si falta alguna, se
reporta.

**Why this priority**: es el movimiento que convierte el registro en rastreo real.

**Independent Test**: despachar dos guías en Huamanga con el vehículo ATQ-482, iniciar sesión
como atención en Pisco, registrar la llegada de una y reportar la otra como faltante.

**Acceptance Scenarios**:

1. **Given** guías registradas en Huamanga, **When** atención registra la salida con ATQ-482,
   **Then** cada guía pasa a "En tránsito" con el vehículo y la hora.
2. **Given** ATQ-482 llega a Pisco, **When** se escanea una guía con destino Lima Centro,
   **Then** queda "En parada intermedia, Pisco".
3. **Given** una guía con destino Pisco, **When** se escanea, **Then** queda "En agencia destino"
   y aparece en "Por entregar aquí".
4. **Given** una guía esperada que no llegó, **When** atención reporta faltantes, **Then** se
   registra un evento "Faltante en Pisco" visible para administración.
5. **Given** atención de Huancayo, **When** intenta registrar la llegada de una guía que no va ni
   pasa por Huancayo, **Then** el sistema lo rechaza con un mensaje claro.

---

### User Story 4 - Entregar al destinatario (Priority: P2)

En la agencia destino, atención busca la guía, valida el DNI de quien recoge, cobra si es
contraentrega, toma una foto opcional y marca la entrega.

**Why this priority**: cierra el ciclo y el cobro pendiente.

**Independent Test**: entregar una guía contraentrega en Lima Centro.

**Acceptance Scenarios**:

1. **Given** una guía en agencia destino, **When** el DNI coincide con el del destinatario,
   **Then** el sistema lo confirma y habilita la entrega.
2. **Given** una guía contraentrega, **When** aún no se registró el cobro, **Then** el botón
   "Marcar como entregada" permanece deshabilitado con el motivo visible.
3. **Given** un DNI que no coincide, **When** se intenta entregar, **Then** el sistema lo impide.
4. **Given** la entrega completa, **Then** la guía queda "Entregada" con hora, usuario y foto si
   se tomó.

---

### User Story 5 - Cobrar con Plin, Yape o Interbank (Priority: P2)

Atención muestra el QR de la agencia. El cliente paga desde su app y atención registra el número
de operación; el pago queda "por verificar" hasta que alguien con acceso a la cuenta lo confirma.

**Why this priority**: los pagos digitales son el medio más usado y necesitan control.

**Independent Test**: registrar un pago Yape con número de operación y confirmarlo desde Pagos.

**Acceptance Scenarios**:

1. **Given** una guía por cobrar, **When** atención registra medio, monto y número de operación,
   **Then** el pago aparece en "Por verificar".
2. **Given** un pago por verificar, **When** se confirma, **Then** pasa a "Verificado" con quién
   y cuándo, y la guía queda pagada.
3. **Given** un número de operación ya registrado para el mismo medio, **When** se intenta
   registrar otra vez, **Then** el sistema avisa que está duplicado.

---

### User Story 6 - El chofer carga y descarga (Priority: P2)

Wilber inicia sesión en su celular y ve su vehículo, la ruta del día y los paquetes a bordo.
Escanea cada paquete al cargarlo y al descargarlo.

**Why this priority**: da trazabilidad dentro del vehículo y evita pérdidas.

**Independent Test**: iniciar sesión como chofer, cargar una guía despachada a su vehículo y
descargarla en Pisco.

**Acceptance Scenarios**:

1. **Given** guías despachadas a ATQ-482, **When** el chofer escanea una, **Then** queda "A bordo"
   con hora.
2. **Given** una guía de otro vehículo, **When** el chofer la escanea, **Then** el sistema la
   rechaza.
3. **Given** el chofer en su pantalla, **Then** solo ve su vehículo y sus paquetes.

---

### User Story 7 - Panel del día de la agencia (Priority: P3)

Al entrar, atención ve el estado de la red (vehículos en el mapa), el tablero de cifras del día
(registradas hoy, en camino, por entregar aquí, cobrado hoy), lo que requiere su atención
(pagos por verificar, guías demoradas más de 48 h, entregas listas) y las últimas encomiendas.

**Why this priority**: orienta el trabajo, pero depende de que existan los demás módulos.

**Independent Test**: con datos de ejemplo, comprobar que cada cifra coincide con un conteo
manual de las guías de la agencia.

**Acceptance Scenarios**:

1. **Given** 3 guías registradas hoy en Huamanga, **Then** "Registradas hoy" muestra 3.
2. **Given** una guía sin movimiento por más de 48 h, **Then** aparece en "Requiere tu atención"
   como demorada.

---

### User Story 8 - Administrar la red (Priority: P3)

Administración crea, edita y desactiva usuarios; mantiene agencias, vehículos y su chofer, rutas
con sus paradas y tarifas (precio base por ruta más precio por kg).

**Why this priority**: necesario para operar, pero los datos iniciales ya vienen cargados.

**Independent Test**: crear un usuario de atención para Pisco, iniciar sesión con él y desactivarlo.

**Acceptance Scenarios**:

1. **Given** un usuario desactivado, **When** intenta iniciar sesión, **Then** no puede y sus
   sesiones abiertas terminan.
2. **Given** una tarifa modificada, **Then** solo afecta a las guías registradas después.
3. **Given** atención o chofer, **When** intentan abrir administración, **Then** el sistema
   lo impide.

### Edge Cases

- Dos personas registran guías al mismo tiempo: los códigos nunca se repiten.
- Una guía escaneada dos veces en la misma agencia: no se duplica el evento; se avisa.
- Intentar entregar una guía que no está en esa agencia o que ya fue entregada: se rechaza.
- Una ruta sin tarifa definida: no se puede registrar la guía y se indica que falta la tarifa.
- Peso con decimales (4.5 kg) y peso 0 o negativo: se acepta el primero y se rechaza el segundo.
- La foto de entrega es muy grande: se reduce antes de guardarse; si aun así excede el límite,
  se pide otra.
- Sesión vencida a mitad de un registro: se pide volver a iniciar sesión sin perder lo escrito
  en pantalla.
- Fin de año: el correlativo de la guía reinicia en 0001 con el año nuevo.

## Requirements *(mandatory)*

### Functional Requirements

**Público**

- **FR-001**: La portada MUST permitir buscar una guía por su código (NPK-AAAA-NNNN), sin
  importar mayúsculas ni espacios.
- **FR-002**: La página de rastreo MUST mostrar estado actual, línea de tiempo de eventos con
  agencia y hora de Lima, mapa con origen, ubicación actual y destino, contenido general, estado
  del pago y requisitos para recoger.
- **FR-003**: El rastreo público MUST mostrar remitente y destinatario solo como iniciales y
  nunca DNI ni teléfono.

**Acceso y roles**

- **FR-004**: El personal MUST iniciar sesión con usuario y contraseña; tras 5 intentos fallidos
  seguidos la cuenta espera 15 minutos.
- **FR-005**: El sistema MUST distinguir los roles administración, atención (con una agencia) y
  chofer (con un vehículo), y aplicar los permisos en cada operación.
- **FR-006**: La sesión MUST caducar a las 12 horas o al cerrar sesión.

**Registro**

- **FR-007**: El registro MUST seguir los pasos remitente, destinatario, paquete, destino y
  ruta, cobro y etiqueta, validando DNI (8 dígitos), teléfono (9 dígitos), peso (> 0) y destino
  distinto del origen.
- **FR-008**: El flete MUST calcularse como precio de la ruta hasta 1 kg, más el precio por kg
  adicional por cada kg (o fracción) sobre el primero, más el recargo por frágil de la ruta, el
  embalaje NetPack (caja o sobre) y la entrega a domicilio cuando se eligen.
- **FR-009**: Cada guía MUST recibir un código único NPK-AAAA-NNNN correlativo por año.
- **FR-010**: El cobro MUST permitir "pagado en origen" (efectivo, Plin, Yape o transferencia
  Interbank) o "contraentrega".
- **FR-011**: El sistema MUST generar una etiqueta imprimible con QR que lleva a la página de
  rastreo de la guía.

**Movimiento**

- **FR-012**: Atención MUST poder registrar la salida de guías de su agencia asignando un
  vehículo activo.
- **FR-013**: Atención MUST poder registrar llegadas escaneando o escribiendo guías; el sistema
  decide "parada intermedia" o "en agencia destino" según la ruta de la guía.
- **FR-014**: Atención MUST poder reportar guías faltantes de un vehículo que llegó.
- **FR-015**: El chofer MUST poder marcar guías de su vehículo como cargadas y descargadas.
- **FR-016**: Cada cambio de estado MUST quedar como un evento con agencia, usuario, vehículo si
  aplica y hora; los eventos no se editan ni se borran.

**Entrega y pagos**

- **FR-017**: La entrega MUST exigir que el DNI de quien recoge coincida con el del destinatario.
- **FR-018**: Una guía con pago pendiente MUST tener su cobro verificado antes de entregarse.
- **FR-019**: La entrega MAY adjuntar una foto, que se guarda reducida.
- **FR-020**: Los pagos digitales MUST registrar medio, monto y número de operación, quedar "por
  verificar" y pasar a "verificado" cuando un usuario autorizado los confirma.
- **FR-021**: El sistema MUST rechazar un número de operación repetido para el mismo medio.
- **FR-022**: La pantalla de pagos MUST mostrar el QR de cobro de la agencia y los datos de la
  cuenta Interbank configurados por administración.

**Panel y administración**

- **FR-023**: El panel de atención MUST mostrar el mapa con vehículos y paradas, las cuatro
  cifras del día de su agencia, los pendientes (pagos por verificar, guías con más de 48 h sin
  movimiento, entregas listas) y las últimas 10 encomiendas filtrables por estado.
- **FR-024**: Administración MUST poder crear, editar y desactivar usuarios y asignarles rol,
  agencia o vehículo.
- **FR-025**: Administración MUST poder mantener agencias, vehículos (placa, modelo, chofer),
  rutas (paradas en orden) y tarifas por ruta.
- **FR-026**: La interfaz MUST ofrecer tema claro y oscuro, recordar la elección y estar en
  español de Perú.

### Key Entities

- **Agencia**: nombre, ciudad, departamento, dirección, horario, ubicación en el mapa, datos de
  cobro (QR y cuenta).
- **Usuario**: nombre, usuario, rol, agencia o vehículo, activo o no.
- **Vehículo**: placa, modelo, chofer asignado, ruta actual, activo o no.
- **Ruta**: secuencia ordenada de agencias (por ejemplo Huamanga → Pisco → Lima Centro).
- **Tarifa**: origen, destino, ruta, precio hasta 1 kg, precio por kg adicional, recargo frágil,
  vigente desde.
- **Encomienda (guía)**: código, remitente y destinatario (nombre, DNI, teléfono), peso, medidas,
  embalaje, frágil, descripción, origen, destino, ruta, desglose del flete, modo de cobro, estado,
  vehículo actual.
- **Evento**: guía, tipo, agencia, usuario, vehículo, fecha y hora, nota.
- **Pago**: guía, medio, monto, número de operación, estado, registrado por, verificado por.
- **Entrega**: guía, DNI de quien recoge, foto opcional, usuario, fecha y hora.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Atención registra una encomienda completa, con etiqueta, en menos de 2 minutos.
- **SC-002**: Un cliente encuentra el estado de su guía en menos de 10 segundos desde la portada.
- **SC-003**: El 100 % de los cambios de estado tienen agencia, usuario y hora.
- **SC-004**: Ninguna vista pública expone DNI, teléfono ni nombre completo (0 casos en las
  pruebas).
- **SC-005**: Ningún rol puede ejecutar una operación de otro rol (0 casos en las pruebas de
  permisos).
- **SC-006**: El sistema opera para las 4 agencias con hasta 500 guías al día sin costo de
  infraestructura.
- **SC-007**: Las pantallas se usan cómodamente en un celular de 375 px de ancho y en escritorio.

## Assumptions

- Los cobros con Plin, Yape e Interbank se hacen fuera del sistema; NetPack registra y verifica
  el número de operación. No hay integración bancaria automática.
- Las rutas iniciales son Huamanga → Pisco → Lima Centro, Huamanga → Huancayo y
  Huancayo → Lima Centro (y sus inversas).
- El embalaje NetPack cuesta S/ 5.00 (caja) o S/ 2.00 (sobre o bolsa) y la entrega a domicilio
  S/ 8.00; administración puede cambiar esos montos. La entrega a domicilio se registra igual en la
  agencia de destino.
- Quien recoge debe ser el destinatario con su DNI; no se contemplan terceros autorizados.
- El escaneo de QR usa la cámara del dispositivo cuando está disponible; siempre se puede
  escribir el código.
- La primera cuenta de administración se crea al instalar el sistema con una contraseña que se
  cambia al primer ingreso.
- El diseño visual es el del prototipo aprobado (portada con el planeta, recorrido, paneles con
  fondo de valle y tablero de cifras).
