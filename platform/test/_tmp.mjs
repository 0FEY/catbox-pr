import os from 'node:os';
import { syncBuiltinESMExports } from 'node:module';

const nativeTemp = os.tmpdir;
os.tmpdir = () => process.env.CATBOX_TEST_TMP || nativeTemp();
syncBuiltinESMExports();
