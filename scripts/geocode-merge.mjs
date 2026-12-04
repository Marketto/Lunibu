// Fonde l'overlay di geocodifica (.cache/places/geocode.json) nella cache committata (scripts/data-raw/geocode-cache.json).
import { resolve, join } from 'node:path';
import { mergeOverlay } from './places/geocode.mjs';
const committedFile = resolve(process.env.GEOCODE_CACHE_FILE || 'scripts/data-raw/geocode-cache.json');
const overlayFile = join(resolve(process.env.PLACES_CACHE || '.cache/places'), 'geocode.json');
console.log(`Voci fuse nella cache: ${mergeOverlay({ committedFile, overlayFile })}`);
