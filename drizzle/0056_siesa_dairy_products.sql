INSERT INTO "comercial"."order_references" ("supplier", "code", "name") VALUES
('Contegral', '16777', 'MAXI-LECHE 75-18 P. G007'),
('Finca', '02723', 'LECHE STANDARD FORMULA 1 P. G064'),
('Finca', '02812', 'VACAS PRELACTANCIA P. G203'),
('Contegral', '330540-G203', 'PRELACTANCIA P. G203')
ON CONFLICT ("supplier","code") DO NOTHING;
