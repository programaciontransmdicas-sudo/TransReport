export const VISTAS = [
  "Frente",
  "Lateral izquierdo",
  "Lateral derecho",
  "Parte posterior",
  "Interior de cabina",
];

export const VISTA_KILOMETRAJE = "Kilometraje";
export const MIN_FOTOS_ESPEJOS = 2;
export const MAX_FOTOS_ESPEJOS = 4;
export const VISTAS_ESPEJOS = Array.from({ length: MAX_FOTOS_ESPEJOS }, (_, i) => `Espejos ${i + 1}`);
