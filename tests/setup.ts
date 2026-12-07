import { ensurePlaces } from '../src/places/lookup';

// The list of places is loaded on demand in the app; tests that look places up need it ready.
await ensurePlaces();
