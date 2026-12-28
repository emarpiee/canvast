import { packageOn } from "../app/packages";

/** Which files of the Library the painting view opens: the one rule, for every place that offers Open in painting. */

/** A flat picture it reads (opened as one layer). */
export const OPENS_PICTURE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
/** A painting with layers, or a picture. */
export const opensInPainting = (name: string): boolean => /\.(ora|kra|psd|psb|clip)$/i.test(name) || OPENS_PICTURE.test(name);
/** Open in painting is offered for this file: the painting view is on and reads it. */
export const paintable = (name: string): boolean => packageOn("painting") && opensInPainting(name);
