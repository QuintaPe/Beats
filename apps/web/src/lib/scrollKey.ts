import type { Location } from 'react-router';

/**
 * Clave para `<ScrollRestoration>`. React Router da la clave «default» a toda página abierta con una carga completa
 * (escribir la URL, un enlace externo): todas compartirían la posición guardada y una página nueva se abriría a media
 * altura. En ese caso se usa la ruta; en las navegaciones normales, la clave de la entrada del historial.
 */
export const scrollKey = (location: Location) => (location.key === 'default' ? location.pathname : location.key);
