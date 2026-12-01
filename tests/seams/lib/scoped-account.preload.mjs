import { syncBuiltinESMExports } from "node:module";
import os from "node:os";

os.userInfo = () => ({ homedir: process.env.CALMER_TEST_ACCOUNT });
syncBuiltinESMExports();
