/** Standard construction / specification notes printed with the shielding recommendations. */
export interface ConstructionNote {
  id: string;
  title: string;
  text: string;
  include: boolean;
}

const KEY = 'shieldplan-notes-default';

/** Built-in notes, based on NCRP 147 Sections 2.3–2.6 and 6. Edit freely per project or save your firm's wording as the default. */
export function defaultNotes(): ConstructionNote[] {
  const n = (id: string, title: string, text: string, include = true): ConstructionNote => ({ id, title, text, include });
  return [
    n(
      'height',
      'Height of wall shielding',
      'Unless noted otherwise, wall shielding shall extend continuously from the finished floor to at least 7′-0″ (2.1 m) above the finished floor. Where added shielding is also required in the ceiling or the floor above, the wall shielding shall extend to meet it.',
    ),
    n(
      'sheet',
      'Sheet lead and joints',
      'Lead-backed gypsum wallboard shall be installed with the lead toward the room containing the radiation source unless noted otherwise. Joints between lead sheets shall have their surfaces in contact and overlap by at least 1/2″ (13 mm), or be backed with a lead strip of the same thickness. Steel screws or nails securing the lead need not be covered.',
    ),
    n(
      'penetrations',
      'Penetrations and recessed boxes',
      'Electrical boxes, conduit, ducts, piping, medical gas outlets and other openings in shielded barriers below the shielding height shall be backed or baffled with lead at least equal to the shielding they displace, extending beyond the opening on all sides. Field changes to openings in shielded barriers shall be reported to the architect and the qualified expert before the barrier is closed.',
    ),
    n(
      'doors',
      'Doors and frames',
      'Doors in shielded barriers shall provide at least the shielding specified for that barrier. For lead-lined doors, the inside of the frame shall be lined with a single lead sheet worked into the frame contour to overlap the adjoining wall shielding. Where a wood door is credited, it shall be solid-core (AWI PC-5 or equivalent) or mineral-core (AWI C-45 or equivalent).',
    ),
    n(
      'windows',
      'View windows',
      'View windows shall be lead glass or lead acrylic with a lead equivalence at least equal to that specified for the surrounding barrier, installed in a frame whose lead overlaps the wall shielding.',
    ),
    n(
      'slabs',
      'Floor and ceiling slabs',
      'Concrete slabs credited in this report are assumed to have the stated minimum thickness (above the flutes for slabs on metal deck) and density. Notify the qualified expert if slab thickness, density or construction differ from these assumptions, or if cores or openings are added in the shielded area.',
    ),
    n(
      'substitutions',
      'Substitute materials',
      'Lead-equivalent products or other materials may be substituted only with the qualified expert’s approval and documented lead equivalence at the relevant tube potential.',
    ),
    n(
      'verification',
      'Inspection and verification',
      'The shielding should be inspected before it is concealed. A radiation protection survey shall be performed by a qualified expert after installation and before clinical use, to confirm that the shielding design goals are met (NCRP 147 Section 6).',
    ),
    n(
      'changes',
      'Changes to the design basis',
      'These recommendations are based on the equipment, workloads, room layout and use of adjacent areas stated in this report. Any change to these shall be reviewed by a qualified expert, as additional shielding may be required.',
    ),
    n(
      'regulations',
      'Regulations',
      'State and local regulations take precedence where more restrictive, including requirements for warning signs, warning lights and plan submittal.',
    ),
  ];
}

export function loadSavedNotes(): ConstructionNote[] | null {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    return raw ? (JSON.parse(raw) as ConstructionNote[]) : null;
  } catch {
    return null;
  }
}

export function saveNotesDefault(n: ConstructionNote[]): boolean {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(n));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedNotes() {
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
