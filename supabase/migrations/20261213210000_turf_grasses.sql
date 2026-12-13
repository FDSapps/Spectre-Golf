-- One official list of grass names used everywhere in Spectre, and turf per
-- course area that allows hole-by-hole differences (partial renovations) and
-- a seasonal overseed grass. Michael, Dec 13 2026.

create table turf_grasses (
  id       text primary key check (id ~ '^[a-z0-9-]+$'),
  name     text not null unique,          -- what people see, e.g. "TifEagle bermudagrass"
  species  text not null,                 -- the group it is listed under
  season   text not null check (season in ('warm', 'cool')),
  sort     smallint not null default 0,
  active   boolean not null default true  -- retired names stay for old records
);

alter table turf_grasses enable row level security;
create policy turf_grasses_read on turf_grasses for select using (true);
create policy turf_grasses_write on turf_grasses
  for all using (is_spectre_staff()) with check (is_spectre_staff());

insert into turf_grasses (id, name, species, season, sort) values
  -- Cool season
  ('creeping-bentgrass',  'Creeping bentgrass',        'Creeping bentgrass', 'cool', 100),
  ('bent-penncross',      'Penncross bentgrass',       'Creeping bentgrass', 'cool', 101),
  ('bent-a1',             'Penn A-1 bentgrass',        'Creeping bentgrass', 'cool', 102),
  ('bent-a4',             'Penn A-4 bentgrass',        'Creeping bentgrass', 'cool', 103),
  ('bent-007',            '007 bentgrass',             'Creeping bentgrass', 'cool', 104),
  ('bent-declaration',    'Declaration bentgrass',     'Creeping bentgrass', 'cool', 105),
  ('bent-l93',            'L-93 bentgrass',            'Creeping bentgrass', 'cool', 106),
  ('bent-pure-distinction','Pure Distinction bentgrass','Creeping bentgrass', 'cool', 107),
  ('bent-t1',             'T-1 bentgrass',             'Creeping bentgrass', 'cool', 108),
  ('bent-tyee',           'Tyee bentgrass',            'Creeping bentgrass', 'cool', 109),
  ('bent-v8',             'V8 bentgrass',              'Creeping bentgrass', 'cool', 110),
  ('colonial-bentgrass',  'Colonial bentgrass',        'Other bentgrass',    'cool', 120),
  ('velvet-bentgrass',    'Velvet bentgrass',          'Other bentgrass',    'cool', 121),
  ('poa-annua',           'Poa annua (annual bluegrass)','Bluegrass',        'cool', 130),
  ('poa-trivialis',       'Poa trivialis (rough bluegrass)','Bluegrass',     'cool', 131),
  ('kentucky-bluegrass',  'Kentucky bluegrass',        'Bluegrass',          'cool', 132),
  ('perennial-ryegrass',  'Perennial ryegrass',        'Ryegrass',           'cool', 140),
  ('annual-ryegrass',     'Annual ryegrass',           'Ryegrass',           'cool', 141),
  ('intermediate-ryegrass','Intermediate ryegrass',    'Ryegrass',           'cool', 142),
  ('tall-fescue',         'Tall fescue',               'Fescue',             'cool', 150),
  ('fine-fescue',         'Fine fescue',               'Fescue',             'cool', 151),
  ('creeping-red-fescue', 'Strong creeping red fescue','Fescue',             'cool', 152),
  ('chewings-fescue',     'Chewings fescue',           'Fescue',             'cool', 153),
  ('hard-fescue',         'Hard fescue',               'Fescue',             'cool', 154),
  -- Warm season
  ('bermudagrass',        'Bermudagrass (common)',     'Bermudagrass',       'warm', 200),
  ('berm-tifway',         'Tifway 419 bermudagrass',   'Bermudagrass',       'warm', 201),
  ('berm-celebration',    'Celebration bermudagrass',  'Bermudagrass',       'warm', 202),
  ('berm-latitude36',     'Latitude 36 bermudagrass',  'Bermudagrass',       'warm', 203),
  ('berm-northbridge',    'NorthBridge bermudagrass',  'Bermudagrass',       'warm', 204),
  ('berm-patriot',        'Patriot bermudagrass',      'Bermudagrass',       'warm', 205),
  ('berm-tifgrand',       'TifGrand bermudagrass',     'Bermudagrass',       'warm', 206),
  ('berm-tiftuf',         'TifTuf bermudagrass',       'Bermudagrass',       'warm', 207),
  ('berm-tifdwarf',       'TifDwarf bermudagrass',     'Bermudagrass',       'warm', 208),
  ('ultradwarf-bermudagrass','Ultradwarf bermudagrass','Ultradwarf bermudagrass','warm', 220),
  ('ud-tifeagle',         'TifEagle bermudagrass',     'Ultradwarf bermudagrass','warm', 221),
  ('ud-champion',         'Champion bermudagrass',     'Ultradwarf bermudagrass','warm', 222),
  ('ud-miniverde',        'MiniVerde bermudagrass',    'Ultradwarf bermudagrass','warm', 223),
  ('ud-sunday',           'Sunday bermudagrass',       'Ultradwarf bermudagrass','warm', 224),
  ('berm-tahoma31',       'Tahoma 31 bermudagrass',    'Bermudagrass',       'warm', 209),
  ('zoysiagrass',         'Zoysiagrass',               'Zoysiagrass',        'warm', 240),
  ('zoy-zeon',            'Zeon zoysiagrass',          'Zoysiagrass',        'warm', 241),
  ('zoy-meyer',           'Meyer zoysiagrass',         'Zoysiagrass',        'warm', 242),
  ('zoy-emerald',         'Emerald zoysiagrass',       'Zoysiagrass',        'warm', 243),
  ('zoy-diamond',         'Diamond zoysiagrass',       'Zoysiagrass',        'warm', 244),
  ('zoy-zorro',           'Zorro zoysiagrass',         'Zoysiagrass',        'warm', 245),
  ('seashore-paspalum',   'Seashore paspalum',         'Seashore paspalum',  'warm', 260),
  ('pas-platinum',        'Platinum TE paspalum',      'Seashore paspalum',  'warm', 261),
  ('pas-seadwarf',        'SeaDwarf paspalum',         'Seashore paspalum',  'warm', 262),
  ('pas-seastar',         'SeaStar paspalum',          'Seashore paspalum',  'warm', 263),
  ('pas-sea-isle-2000',   'Sea Isle 2000 paspalum',    'Seashore paspalum',  'warm', 264),
  ('pas-sea-isle-supreme','Sea Isle Supreme paspalum', 'Seashore paspalum',  'warm', 265),
  ('kikuyugrass',         'Kikuyugrass',               'Other warm season',  'warm', 280),
  ('st-augustinegrass',   'St. Augustinegrass',        'Other warm season',  'warm', 281),
  ('centipedegrass',      'Centipedegrass',            'Other warm season',  'warm', 282),
  ('bahiagrass',          'Bahiagrass',                'Other warm season',  'warm', 283),
  ('buffalograss',        'Buffalograss',              'Other warm season',  'warm', 284);

-- course_turf held free-typed names and was empty; rebuild it on the list.
drop table course_turf;

create table course_turf (
  course_id      uuid not null references courses(id) on delete cascade,
  hole           smallint not null check (hole between 0 and 72),  -- 0 = every hole
  feature        text not null check (feature in ('tees', 'fairway', 'approach', 'green', 'collar', 'rough')),
  grass          text not null references turf_grasses(id),
  overseed       text references turf_grasses(id),
  overseed_from  smallint check (overseed_from between 1 and 12),
  overseed_to    smallint check (overseed_to between 1 and 12),
  updated_at     timestamptz not null default now(),
  primary key (course_id, hole, feature),
  check ((overseed is null) = (overseed_from is null) and (overseed is null) = (overseed_to is null))
);

alter table course_turf enable row level security;
create policy course_turf_read on course_turf
  for select using (is_spectre_staff() or is_course_member(course_id) or is_partner_admin_for_course(course_id));
create policy course_turf_write on course_turf
  for all using (is_spectre_staff() or has_course_permission(course_id, 'manage_course'))
  with check (is_spectre_staff() or has_course_permission(course_id, 'manage_course'));
