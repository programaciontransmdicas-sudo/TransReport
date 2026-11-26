BEGIN;
ALTER TABLE transreport.fotos_vehiculos
  DROP CONSTRAINT fotos_vehiculos_vista_check;
ALTER TABLE transreport.fotos_vehiculos
  ADD CONSTRAINT fotos_vehiculos_vista_check CHECK (
    vista IN ('Frente','Lateral izquierdo','Lateral derecho','Parte posterior',
      'Interior de cabina','Espejos 1','Espejos 2')
  );
COMMIT;
