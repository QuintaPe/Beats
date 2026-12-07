-- 0004_services — Servicios (online y presenciales) que se contratan por el formulario de contacto, sin pago en la web.
-- Ver docs/14-plan-servicios-y-productos.md (Fase 7).
-- La carga inicial es el contenido real que facilitó el cliente (no son datos de prueba); todo es editable desde el panel.

CREATE TABLE services (
  id           TEXT PRIMARY KEY,
  category     TEXT NOT NULL CHECK (category IN ('online','studio')),
  title        TEXT NOT NULL,
  subtitle     TEXT NOT NULL DEFAULT '',
  slug         TEXT NOT NULL UNIQUE,
  price_cents  INTEGER CHECK (price_cents IS NULL OR price_cents >= 0),
  price_label  TEXT NOT NULL DEFAULT '',
  summary      TEXT NOT NULL DEFAULT '',
  body         TEXT NOT NULL DEFAULT '',
  note         TEXT NOT NULL DEFAULT '',
  ideal_for    TEXT NOT NULL DEFAULT '',
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_featured  INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0,1)),
  is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  -- Sin precio, siempre hay un texto que mostrar en su lugar («Consultar»…).
  CHECK (price_cents IS NOT NULL OR price_label <> '')
);
CREATE INDEX ix_services_category ON services(category, is_active, sort_order);

-- Mensajes de contacto: servicio por el que se pregunta (con copia del nombre) y otra vía de respuesta.
ALTER TABLE contact_messages ADD COLUMN service_id TEXT REFERENCES services(id) ON DELETE SET NULL;
ALTER TABLE contact_messages ADD COLUMN service_title TEXT;
ALTER TABLE contact_messages ADD COLUMN reply_contact TEXT;
CREATE INDEX ix_contact_service ON contact_messages(service_id, created_at DESC);

INSERT INTO services (id, category, title, subtitle, slug, price_cents, price_label, summary, body, note, ideal_for,
                      sort_order, is_featured) VALUES
('01938000-0000-7000-8000-000000000201', 'online', 'Mezcla y master online', '', 'mezcla-y-master-online', 5000, 'por canción', '¿Tienes una canción grabada y quieres llevarla a un resultado profesional? Envíanos tus voces y tu instrumental y nos encargaremos del tratamiento y acabado de tu canción.', '## ¿Qué incluye?
- Escucha y revisión inicial de los archivos.
- Preparación y organización de las pistas vocales.
- Ecualización, compresión y tratamiento de las voces.
- Aplicación de efectos y procesamiento vocal según el estilo de la canción.
- Integración de las voces con la instrumental.
- Ajuste de volúmenes, frecuencias y dinámica.
- Mezcla final de la canción.
- Masterización para conseguir un acabado equilibrado y preparado para su distribución digital.

## ¿Qué tienes que enviarnos?
1. La instrumental en WAV de buena calidad.
2. Las voces separadas en archivos individuales, preferiblemente sin efectos ni procesamiento.
3. Una referencia musical para conocer el sonido que buscas.
4. Indicaciones especiales sobre efectos, afinación o tratamiento vocal, si las tienes.

## ¿Qué recibirás?
La canción terminada en formato de audio de alta calidad, lista para escuchar y utilizar en tus plataformas musicales. Los formatos de entrega se concretarán al confirmar el pedido.', 'Este servicio está pensado para canciones que ya tienen su instrumental y sus grabaciones vocales preparadas. No incluye una nueva grabación presencial ni la creación de una instrumental desde cero.', '', 10, 1),
('01938000-0000-7000-8000-000000000202', 'online', 'Master online', '', 'master-online', 3000, 'por canción', 'Si ya tienes tu canción mezclada y únicamente necesitas el acabado final, puedes contratar nuestro servicio de mastering independiente.', 'Nos encargamos de revisar la mezcla y trabajar sobre el archivo estéreo para conseguir un resultado equilibrado, con una buena relación entre volumen, dinámica y claridad.

## ¿Qué incluye?
- Revisión técnica de la mezcla recibida.
- Ajuste tonal y control de frecuencias.
- Tratamiento de dinámica.
- Control de picos y nivel de salida.
- Masterización final.
- Exportación del archivo terminado.

## ¿Qué tienes que enviarnos?
Tu mezcla final en WAV, preferiblemente sin limitadores ni procesamiento de masterización excesivo, y una referencia si tienes algún sonido concreto en mente.

## ¿Qué recibirás?
El archivo masterizado de tu canción, preparado para su distribución digital.', 'El mastering no sustituye a una mezcla. Si la canción presenta problemas importantes de balance o de grabación, te lo comunicaremos antes de comenzar.', '', 20, 0),
('01938000-0000-7000-8000-000000000203', 'online', 'Plantilla vocal personalizada para FL Studio', '', 'plantilla-vocal-personalizada', NULL, 'Consultar según configuración y necesidades', '¿Quieres conseguir un sonido vocal cuidado sin tener que configurar todos los plugins desde cero? Creamos una plantilla de FL Studio desde cero, adaptada a tu voz, tus necesidades y el sonido que buscas.', 'No se trata de descargar una cadena genérica de efectos. Preparamos un proyecto organizado para que puedas abrirlo, conectar tu micrófono y empezar a grabar con una configuración previamente preparada.

## ¿Qué incluye?
- Creación de un proyecto personalizado en FL Studio.
- Cadena de plugins vocales configurada desde cero.
- Configuración de ecualización y compresión.
- Ajustes de afinación mediante Auto-Tune u otro plugin compatible, según el equipo disponible.
- Procesamiento vocal y efectos.
- Organización de canales y buses.
- Configuración de las rutas de grabación y monitorización.
- Ajustes adaptados a las características de tu voz y al sonido que buscas.

## ¿Cómo funciona?
1. Nos envías una grabación de tu voz en seco.
2. Nos indicas el estilo musical y el sonido vocal que buscas.
3. Revisamos tu caso y preparamos la cadena de plugins.
4. Recibes el proyecto de FL Studio listo para abrir y utilizar.

## ¿Qué recibirás?
- Archivo de proyecto de FL Studio.
- Cadena vocal configurada.
- Organización de efectos y canales.
- Indicaciones para utilizar correctamente la plantilla.', 'Compatibilidad: exclusivamente FL Studio. Los plugins de terceros necesarios deben estar instalados y disponer de las licencias correspondientes en tu ordenador.

El resultado dependerá también de tu micrófono, interfaz, acústica y calidad de grabación. Una plantilla no sustituye a una buena técnica de grabación.', '', 30, 0),
('01938000-0000-7000-8000-000000000204', 'online', 'EP / Álbum', '', 'ep-album', NULL, 'Presupuesto personalizado', '¿Quieres desarrollar varias canciones manteniendo una misma identidad sonora? En MPR Beats trabajamos en proyectos completos para artistas que quieren preparar un EP o álbum, adaptando el presupuesto al número de canciones y al trabajo necesario.', '## El proyecto puede incluir
- Planificación y organización de las canciones.
- Producción musical y selección de instrumentales, según lo acordado.
- Edición y preparación de las voces.
- Mezcla individual de cada canción.
- Masterización de las canciones.
- Coherencia sonora entre los diferentes temas.
- Asesoramiento durante el desarrollo del proyecto.

Cada EP o álbum tiene unas necesidades diferentes. Por eso, elaboramos un presupuesto personalizado según el número de canciones, las instrumentales disponibles y el tipo de producción que necesites.', '', '', 40, 0),
('01938000-0000-7000-8000-000000000205', 'online', 'Beats personalizados', '', 'beats-personalizados', 13000, 'por beat personalizado', 'Creamos una instrumental adaptada a tu identidad musical y a la dirección sonora que quieres darle a tu próximo lanzamiento.', 'Si tienes una referencia, una idea melódica o simplemente buscas un sonido diferente, trabajamos a partir de tus indicaciones para desarrollar una producción personalizada.

## ¿Qué incluye?
- Desarrollo de una instrumental original.
- Selección y creación de melodías.
- Diseño de batería y percusión.
- Bajo y elementos rítmicos.
- Estructura adaptada a la canción.
- Organización y acabado de la instrumental.
- Entrega de la instrumental final en formato de audio.

## ¿Cómo funciona?
Primero nos envías tus referencias musicales y nos explicas qué sonido buscas. A partir de ahí, desarrollamos la producción y te mostramos el resultado para valorar los ajustes acordados.', 'Las condiciones de licencia, exclusividad, derechos de uso y posibles entregas de archivos separados se acuerdan antes de iniciar el trabajo. El precio no implica automáticamente una cesión exclusiva de todos los derechos.', '', 50, 1),
('01938000-0000-7000-8000-000000000206', 'studio', 'Express', '1 canción completa', 'express', 7000, 'por canción', 'Una opción para artistas que quieren grabar y terminar una canción en una misma sesión.', '## Incluye
- Entre 2 y 3 horas de sesión de estudio.
- Grabación de voces.
- Dirección y asistencia durante la grabación.
- Preparación y organización de las tomas.
- Mezcla de la instrumental.
- Edición y mezcla vocal.
- Aplicación de efectos y procesamiento vocal.
- Masterización de la canción.
- Entrega de la canción terminada.', '', 'Artistas que quieren terminar un single, probar el estudio o trabajar en una canción concreta sin contratar un paquete de varias canciones.', 10, 0),
('01938000-0000-7000-8000-000000000207', 'studio', 'Doble', '2 canciones completas', 'doble', 12000, 'por 2 canciones completas', 'Un paquete pensado para artistas que quieren aprovechar una misma visita al estudio para desarrollar dos canciones.', '## Incluye
- Hasta 4 horas de sesión de estudio.
- Grabación de 2 canciones.
- Dirección y asistencia durante las sesiones.
- Organización de las grabaciones.
- Mezcla de ambas instrumentales.
- Edición y mezcla de las voces de cada canción.
- Procesamiento y efectos vocales.
- Masterización individual de las dos canciones.
- Entrega de las dos canciones terminadas.', '', 'Artistas que están preparando varios lanzamientos y quieren avanzar con más de una canción en una misma sesión.', 20, 1),
('01938000-0000-7000-8000-000000000208', 'studio', 'Emergente', '3 canciones completas', 'emergente', 17000, 'por 3 canciones completas', 'La opción para artistas que quieren empezar a construir un pequeño catálogo musical y salir del estudio con tres canciones terminadas.', '## Incluye
- Hasta 6 horas de sesión de estudio.
- Grabación de 3 canciones.
- Dirección y asistencia durante la grabación.
- Organización de las tomas vocales.
- Mezcla de las tres instrumentales.
- Edición y mezcla vocal de cada canción.
- Procesamiento y efectos vocales.
- Masterización individual de las tres canciones.
- Entrega de las tres canciones terminadas.', '', 'Artistas que quieren preparar varios temas, trabajar en un pequeño proyecto o disponer de varias canciones listas para sus próximos lanzamientos.', 30, 0),
('01938000-0000-7000-8000-000000000209', 'studio', 'Horas adicionales', '', 'horas-adicionales', 2000, 'por hora adicional', 'Si necesitas prolongar tu sesión o superar el tiempo incluido en el paquete contratado, puedes ampliar el tiempo de estudio.', '', 'Las horas adicionales se acuerdan con antelación y están sujetas a disponibilidad.', '', 40, 0);

-- Textos de las páginas de servicios (JSON, como el resto de site_settings).
INSERT INTO site_settings (key, value) VALUES
('servicesOnlineIntro', '"Trabajamos a distancia para que puedas acceder a nuestros servicios sin necesidad de desplazarte al estudio. Solo necesitas enviarnos tus archivos y explicarnos qué resultado buscas."'),
('servicesOnlineInfo', '"- Los archivos deben enviarse en los formatos y condiciones indicados para cada servicio.\n- Antes de comenzar, revisaremos el material recibido.\n- Si falta algún archivo o existe algún problema técnico, te lo comunicaremos.\n- Los plazos de entrega y las revisiones se acordarán antes de iniciar el trabajo.\n- La entrega se realiza digitalmente."'),
('servicesStudioIntro', '"Si estás en Palma de Mallorca o alrededores, puedes trabajar directamente con nosotros en el estudio MPR Beats.\n\nDisponemos de diferentes modalidades de grabación para que puedas elegir la que mejor se adapte al número de canciones que quieres desarrollar. Todos los paquetes incluyen grabación, mezcla de instrumental, mezcla vocal y mastering."'),
('servicesStudioInfo', '"- Es necesario reservar previamente la sesión.\n- Se recomienda traer la instrumental descargada y preparada para grabar.\n- El tiempo contratado corresponde al tiempo de sesión incluido en el paquete.\n- Si necesitas más tiempo, puedes contratar horas adicionales según disponibilidad.\n- El pago se realiza según las condiciones indicadas al confirmar la reserva."'),
('contactCtaTitle', '"¿Tienes un proyecto en mente?"'),
('contactCtaBody', '"Tanto si necesitas terminar una canción como si buscas desarrollar varias producciones, puedes contactar con nosotros y explicarnos qué tienes en mente.\n\nSi no sabes qué servicio se adapta mejor a tus necesidades, te ayudaremos a encontrar la opción adecuada."')
ON CONFLICT(key) DO NOTHING;
