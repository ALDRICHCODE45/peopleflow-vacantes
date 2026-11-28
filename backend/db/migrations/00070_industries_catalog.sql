-- Expanded industries catalog (frontend-approved list, 2026-11-28): 47 active
-- industries in alphabetical order by label_es (sort_order step 10), «Otro»
-- last. The 9 ids seeded by 00001 are kept (companies reference them); four are
-- relabeled. Additive: no id is changed or deleted.

-- +goose Up
INSERT INTO industries (id, label_es, label_en, sort_order) VALUES
    ('public_administration',    'Administración pública',                'Public administration',              10),
    ('aerospace',                'Aeroespacial',                          'Aerospace',                          20),
    ('agriculture',              'Agricultura, ganadería y pesca',        'Agriculture, livestock and fishing', 30),
    ('food_beverage',            'Alimentos y bebidas',                   'Food and beverage',                  40),
    ('architecture_design',      'Arquitectura y diseño',                 'Architecture and design',            50),
    ('arts_entertainment',       'Artes y entretenimiento',               'Arts and entertainment',             60),
    ('automotive',               'Automotriz',                            'Automotive',                         70),
    ('banking',                  'Banca',                                 'Banking',                            80),
    ('real_estate',              'Bienes raíces',                         'Real estate',                        90),
    ('bpo_call_center',          'Call center y BPO',                     'Call center and BPO',               100),
    ('wholesale',                'Comercio al por mayor',                 'Wholesale',                         110),
    ('ecommerce',                'Comercio electrónico',                  'E-commerce',                        130),
    ('consulting',               'Consultoría',                           'Consulting',                        150),
    ('consumer_goods',           'Consumo masivo',                        'Consumer goods',                    160),
    ('accounting',               'Contabilidad y auditoría',              'Accounting and auditing',           170),
    ('sports_wellness',          'Deportes y bienestar',                  'Sports and wellness',               180),
    ('medical_devices',          'Dispositivos médicos',                  'Medical devices',                   190),
    ('electronics',              'Electrónica y semiconductores',         'Electronics and semiconductors',    210),
    ('energy_utilities',         'Energía y servicios públicos',          'Energy and utilities',              220),
    ('pharmaceutical',           'Farmacéutica',                          'Pharmaceutical',                    230),
    ('research',                 'Investigación y desarrollo',            'Research and development',          250),
    ('facilities_services',      'Limpieza y mantenimiento',              'Facilities services',               260),
    ('logistics_transportation', 'Logística y transporte',                'Logistics and transportation',      270),
    ('industrial_machinery',     'Maquinaria y equipo industrial',        'Industrial machinery',              290),
    ('marketing_advertising',    'Marketing y publicidad',                'Marketing and advertising',         300),
    ('environmental_services',   'Medio ambiente y reciclaje',            'Environmental services',            310),
    ('media_communications',     'Medios y comunicación',                 'Media and communications',          320),
    ('mining',                   'Minería',                               'Mining',                            330),
    ('fashion_textile',          'Moda y textil',                         'Fashion and textiles',              340),
    ('nonprofit',                'Organizaciones sin fines de lucro',     'Nonprofit',                         350),
    ('oil_gas',                  'Petróleo y gas',                        'Oil and gas',                       360),
    ('chemicals',                'Química',                               'Chemicals',                         370),
    ('staffing_recruiting',      'Reclutamiento y recursos humanos',      'Staffing and recruiting',           380),
    ('restaurants_food_service', 'Restaurantes y servicios de alimentos', 'Restaurants and food service',      390),
    ('private_security',         'Seguridad privada',                     'Private security',                  410),
    ('insurance',                'Seguros',                               'Insurance',                         420),
    ('legal',                    'Servicios legales',                     'Legal services',                    440),
    ('telecommunications',       'Telecomunicaciones',                    'Telecommunications',                460);

UPDATE industries AS i SET label_es = v.label_es, label_en = v.label_en, sort_order = v.sort_order, updated_at = now()
FROM (VALUES
    ('retail',        'Comercio al por menor',         'Retail',                  120),
    ('construction',  'Construcción',                  'Construction',            140),
    ('education',     'Educación',                     'Education',               200),
    ('hospitality',   'Hotelería y turismo',           'Hospitality and tourism', 240),
    ('manufacturing', 'Manufactura',                   'Manufacturing',           280),
    ('healthcare',    'Salud',                         'Healthcare',              400),
    ('finance',       'Servicios financieros',         'Financial services',      430),
    ('technology',    'Tecnologías de la información', 'Information technology',  450),
    ('other',         'Otro',                          'Other',                   999)
) AS v(id, label_es, label_en, sort_order)
WHERE i.id = v.id;

-- +goose Down
-- Restores the 00001 seed exactly. Deleting a new id that a company already
-- uses fails on the companies FK, so a rollback never orphans a company.
UPDATE industries AS i SET label_es = v.label_es, label_en = v.label_en, sort_order = v.sort_order, updated_at = now()
FROM (VALUES
    ('technology',    'Tecnología',   'Technology',    10),
    ('retail',        'Comercio',     'Retail',        20),
    ('manufacturing', 'Manufactura',  'Manufacturing', 30),
    ('finance',       'Finanzas',     'Finance',       40),
    ('healthcare',    'Salud',        'Healthcare',    50),
    ('education',     'Educación',    'Education',     60),
    ('construction',  'Construcción', 'Construction',  70),
    ('hospitality',   'Hostelería',   'Hospitality',   80),
    ('other',         'Otro',         'Other',        999)
) AS v(id, label_es, label_en, sort_order)
WHERE i.id = v.id;

DELETE FROM industries WHERE id IN (
    'public_administration', 'aerospace', 'agriculture', 'food_beverage', 'architecture_design',
    'arts_entertainment', 'automotive', 'banking', 'real_estate', 'bpo_call_center', 'wholesale',
    'ecommerce', 'consulting', 'consumer_goods', 'accounting', 'sports_wellness', 'medical_devices',
    'electronics', 'energy_utilities', 'pharmaceutical', 'research', 'facilities_services',
    'logistics_transportation', 'industrial_machinery', 'marketing_advertising', 'environmental_services',
    'media_communications', 'mining', 'fashion_textile', 'nonprofit', 'oil_gas', 'chemicals',
    'staffing_recruiting', 'restaurants_food_service', 'private_security', 'insurance', 'legal',
    'telecommunications'
);
