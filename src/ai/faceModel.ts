export interface FaceDetector { embeddings(image: ImageBitmap): Promise<number[][]> }

const MIN_FACE_PX = 48;
const MIN_FACE_SCORE = 0.6;

/** Lazy-loaded in-browser face detection + embedding (Human). Model weights are downloaded once; images never leave the device. */
export function createFaceDetector(): FaceDetector {
  let human: Promise<import('@vladmandic/human').Human> | null = null;
  const load = async () => {
    const { Human } = await import('@vladmandic/human');
    const h = new Human({
      backend: 'webgl',
      face: {
        enabled: true,
        detector: { rotation: false, maxDetected: 10 },
        mesh: { enabled: true }, iris: { enabled: false }, emotion: { enabled: false },
        description: { enabled: true },
      },
      body: { enabled: false }, hand: { enabled: false }, object: { enabled: false }, gesture: { enabled: false },
    });
    await h.load();
    return h;
  };
  return {
    async embeddings(image) {
      try {
        human ??= load();
        const res = await (await human).detect(image);
        return res.face
          .filter((f) => f.embedding && f.score >= MIN_FACE_SCORE && Math.min(f.size[0], f.size[1]) >= MIN_FACE_PX)
          .map((f) => f.embedding as number[]);
      } catch {
        human = null;
        return [];
      }
    },
  };
}
