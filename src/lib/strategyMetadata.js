import { clockBookDesk } from './clockBookDesk';
import { NF_MSBPEN12_DESK, NF_MSBPEN12_TG_DESK, NF_MSBPEN12_TR_DESK, NF_PEN_12_DESK, NF_PEN_12_DIR_DESK, NF_TGT_PEN12_DESK, NF_TR_PEN_12_DESK, P8S1_DESK, SN_MSBPEN12_DESK, SN_MSBPEN12_TG_DESK, SN_MSBPEN12_TR_DESK, SN_PEN_12_DESK, SN_TGT_PEN12_DESK, SN_TR_PEN12_DESK } from './snS275Desk';

/** Shared static schedule metadata; backend strategy IDs remain unchanged. */

export const STRATEGY_METADATA = {
  SN_S01: { entry: '12:45' },
  SN_S02_V4F: { entry: '09:30' },
  SN_S_54_V4: { entry: '09:15+' },
  SN_S03_V4F: { entry: '09:30' },
  SN_S05_V2: { entry: '09:25' },
  SN_S06_V2: { entry: '09:30' },
  SN_S07_V2: { entry: '14:00' },
  SN_S08: { entry: '12:45+' },
  SN_S09: { entry: '12:30' },
  SN_GLT_01: { entry: '09:16' },
  SN_AC_Base: { entry: '09:19', exit: '15:17' },
  SN_AC_Base_TC: { entry: '09:19', exit: '15:17' },
  SN_AC_Base_TP: { entry: '09:19', exit: '15:17' },
  SN_CC_Base: { entry: '09:19', exit: '15:17' },
  SN_CC_Base_TC: { entry: '09:19', exit: '15:17' },
  SN_CC_Base_TP: { entry: '09:19', exit: '15:17' },
  MANUAL_TEST: { entry: 'Manual' },
  NF_S01_V1: { entry: '09:25' },
  NF_S05_V1: { entry: '09:25' },
  NF_S06_V1: { entry: '09:30' },
  NF_S59_V1: { entry: '11:30' },
  NF_S58_V7: { entry: '12:31+' },
  NF_S310_V1: { entry: '10:00' },
  NF_S0_10: { entry: '09:16' },
  GL_1: { entry: '09:16' },
  N_1: { entry: '09:20', exit: '15:17' },
  N_3: { entry: '09:20', exit: '15:17' },
  N_6: { entry: '10:20', exit: '15:17' },
  N_12: { entry: '14:59', exit: '15:17' },
  NF_FHR: { entry: '10:16', exit: '15:17' },
  NM1: { entry: '09:16', exit: '15:00' },
  NF_CC_Base: { entry: '09:19', exit: '15:17' },
  NF_CC_Base_TC: { entry: '09:19', exit: '15:17' },
  NF_CC_Base_TP: { entry: '09:19', exit: '15:17' },
  NF_CC_Watch: { entry: '09:19', exit: '15:17' },
  NF_CC_Watch_TC: { entry: '09:19', exit: '15:17' },
  NF_CC_Watch_TP: { entry: '09:19', exit: '15:17' },
  SN_RSI_V2F: { entry: '09:37', exit: '15:15' },
  NF_RSI_V2F: { entry: '09:37', exit: '15:15' },
  NF_AC_Base: { entry: '09:19', exit: '15:17' },
  NF_AC_Base_TC: { entry: '09:19', exit: '15:17' },
  NF_AC_Base_TP: { entry: '09:19', exit: '15:17' },
  ...SN_PEN_12_DESK,
  ...NF_PEN_12_DESK,
  ...NF_PEN_12_DIR_DESK,
  ...SN_TGT_PEN12_DESK,
  ...NF_TGT_PEN12_DESK,
  ...SN_TR_PEN12_DESK,
  ...NF_TR_PEN_12_DESK,
  ...SN_MSBPEN12_DESK,
  ...SN_MSBPEN12_TR_DESK,
  ...SN_MSBPEN12_TG_DESK,
  ...NF_MSBPEN12_DESK,
  ...NF_MSBPEN12_TR_DESK,
  ...NF_MSBPEN12_TG_DESK,
  ...P8S1_DESK,
  ...clockBookDesk('NF_S90', '15:17'),
  ...clockBookDesk('SN_275', '15:17'),
};

export const ENTRY_TIMES = Object.fromEntries(
  Object.entries(STRATEGY_METADATA).map(([id, value]) => [id, value.entry])
);

export const EXIT_TIMES = Object.fromEntries(
  Object.entries(STRATEGY_METADATA)
    .filter(([, value]) => value.exit)
    .map(([id, value]) => [id, value.exit])
);
