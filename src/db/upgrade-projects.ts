import "dotenv/config";
import { addProjectStages } from "./project-stages";
import { pool } from "./index";
addProjectStages()
  .then(() => console.log("Project stages updated"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
