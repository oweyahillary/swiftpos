/** office.people.approvals — Approvals (web): POS changes that clash with the cloud. English here; Arabic and Kiswahili in messages/office/people.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const PEOPLE_APPROVALS_WORDS = defineWords('office.people.approvals', {
  title: 'Approvals',
  intro: 'Changes made on a POS that differ from what was changed elsewhere. The POS keeps its own until you decide.',
  couldNotLoad: 'Could not load the changes.',
  couldNotDecide: 'Could not save your decision.',
  appliedEverywhere: "{summary}: the POS's change is applied everywhere.",
  cloudKept: "{summary}: the cloud's is kept; the POS takes it on its next sync.",
  nothingWaits: 'Nothing waits for your approval.',
  onPosBy: 'On a POS by {name}',
  aManager: 'a manager',
  field: 'Field',
  thePos: "The POS's",
  cloudNow: "The cloud's now",
  takePos: "Take the POS's",
  keepCloud: "Keep the cloud's",
  yes: 'yes',
  no: 'no',
  fName: 'Name', fPrice: 'Price', fPrints: 'Prints', fOn: 'On', fStatus: 'Status', fCategory: 'Category',
  fDescription: 'Description', fDays: 'Days', fBarcode: 'Barcode', fPlu: 'PLU', fKitchen: 'Kitchen', fTrackStock: 'Track stock',
  fColour: 'Colour', fIcon: 'Icon', fOrder: 'Order', fCost: 'Cost',
});
