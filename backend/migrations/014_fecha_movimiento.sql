-- Interpreta fechas históricas de forma segura sin alterar los registros.
CREATE OR REPLACE FUNCTION transreport.fecha_movimiento(valor text)
RETURNS timestamptz
LANGUAGE plpgsql IMMUTABLE
AS $$
BEGIN
  IF valor IS NULL OR valor = '' THEN
    RETURN NULL;
  ELSIF valor ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' THEN
    RETURN (valor::timestamp AT TIME ZONE 'America/Lima');
  ELSIF valor ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$' THEN
    RETURN valor::timestamptz;
  END IF;
  RETURN NULL;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
  RETURN NULL;
END;
$$;
