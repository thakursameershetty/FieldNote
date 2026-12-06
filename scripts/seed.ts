// npm run seed: writes seed/demo.json to Firestore (uses your gcloud application-default login).
process.env.DATA_BACKEND = "firestore";
import { resetDemo } from "../src/lib/store";

resetDemo()
  .then(() => {
    console.log(`Seeded Firestore project ${process.env.GOOGLE_CLOUD_PROJECT ?? "(default)"}`);
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
