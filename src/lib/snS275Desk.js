/** Named entry clocks for the PEN_12 books, the 60% target copies, and the trail copies. The engine opens 10 seconds earlier. */

const PEN_12_TIMES = [
  '09:20',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '12:30',
  '13:00',
  '13:30',
  '14:00',
  '14:30',
];

export const PEN_12_EXIT = '15:17';

function pen12Desk(prefix) {
  return Object.fromEntries(
    PEN_12_TIMES.map((entry, index) => [`${prefix}_T${index + 1}`, { entry, exit: PEN_12_EXIT }]),
  );
}

export const SN_PEN_12_PARENT_IDS = PEN_12_TIMES.map((_, index) => `SN_PEN_12_T${index + 1}`);
export const NF_PEN_12_PARENT_IDS = PEN_12_TIMES.map((_, index) => `NF_PEN_12_T${index + 1}`);
export const NF_PEN_12_DIR_PARENT_IDS = PEN_12_TIMES.map((_, index) => `NF_PEN_12_DIR_T${index + 1}`);
export const SN_TGT_PEN12_PARENT_IDS = PEN_12_TIMES.map((_, index) => `SN_TGT_PEN12_T${index + 1}`);
export const NF_TGT_PEN12_PARENT_IDS = PEN_12_TIMES.map((_, index) => `NF_TGT_PEN12_T${index + 1}`);
export const SN_TR_PEN12_PARENT_IDS = PEN_12_TIMES.map((_, index) => `SN_TR_PEN12_T${index + 1}`);
export const NF_TR_PEN_12_PARENT_IDS = PEN_12_TIMES.map((_, index) => `NF_TR_PEN_12_T${index + 1}`);
export const SN_MSBPEN12_PARENT_IDS = PEN_12_TIMES.map((_, index) => `SN_MSBPEN12_T${index + 1}`);
export const SN_MSBPEN12_TR_PARENT_IDS = PEN_12_TIMES.map((_, index) => `SN_MSBPEN12_TR_T${index + 1}`);
export const SN_MSBPEN12_TG_PARENT_IDS = PEN_12_TIMES.map((_, index) => `SN_MSBPEN12_TG_T${index + 1}`);
export const NF_MSBPEN12_PARENT_IDS = PEN_12_TIMES.map((_, index) => `NF_MSBPEN12_T${index + 1}`);
export const NF_MSBPEN12_TR_PARENT_IDS = PEN_12_TIMES.map((_, index) => `NF_MSBPEN12_TR_T${index + 1}`);
export const NF_MSBPEN12_TG_PARENT_IDS = PEN_12_TIMES.map((_, index) => `NF_MSBPEN12_TG_T${index + 1}`);
/** Pendulum V8, one signal, one order: plain, trail (expiry day) and target (days before expiry). */
const P8S1_MODES = ['', '_TR', '_TG'];
const p8s1Ids = (prefix) =>
  P8S1_MODES.flatMap((mode) => PEN_12_TIMES.map((_, index) => `${prefix}${mode}_T${index + 1}`));
const p8s1Desk = (prefix) => Object.assign({}, ...P8S1_MODES.map((mode) => pen12Desk(`${prefix}${mode}`)));
export const NF_P8S1_IDS = p8s1Ids('NF_P8S1');
export const SN_P8S1_IDS = p8s1Ids('SN_P8S1');
export const P8S1_DESK = { ...p8s1Desk('NF_P8S1'), ...p8s1Desk('SN_P8S1') };
export const SN_PEN_12_DESK = pen12Desk('SN_PEN_12');
export const NF_PEN_12_DESK = pen12Desk('NF_PEN_12');
export const NF_PEN_12_DIR_DESK = pen12Desk('NF_PEN_12_DIR');
export const SN_TGT_PEN12_DESK = pen12Desk('SN_TGT_PEN12');
export const NF_TGT_PEN12_DESK = pen12Desk('NF_TGT_PEN12');
export const SN_TR_PEN12_DESK = pen12Desk('SN_TR_PEN12');
export const NF_TR_PEN_12_DESK = pen12Desk('NF_TR_PEN_12');
export const SN_MSBPEN12_DESK = pen12Desk('SN_MSBPEN12');
export const SN_MSBPEN12_TR_DESK = pen12Desk('SN_MSBPEN12_TR');
export const SN_MSBPEN12_TG_DESK = pen12Desk('SN_MSBPEN12_TG');
export const NF_MSBPEN12_DESK = pen12Desk('NF_MSBPEN12');
export const NF_MSBPEN12_TR_DESK = pen12Desk('NF_MSBPEN12_TR');
export const NF_MSBPEN12_TG_DESK = pen12Desk('NF_MSBPEN12_TG');
