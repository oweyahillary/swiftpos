/** office.settings.floorPlan — the floor plan editor (web FloorPlanTab): drag tables into place. Table and zone names stay as typed. English here; Arabic and Kiswahili in messages/office/settings.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const SETTINGS_FLOOR_PLAN_WORDS = defineWords('office.settings.floorPlan', {
  saved: 'Layout saved ✓',
  saveFailed: 'Save failed — try again',
  loading: 'Loading floor plan…',
  noTables: 'No tables yet. Create tables in the Tables tab first.',
  mainHall: 'Main Hall',
  snapToGrid: 'Snap to grid',
  unsaved: '● Unsaved changes',
  saveLayout: 'Save layout',
  section: 'Section: {zone}',
  shape: 'Shape: {shape}',
  shapeRect: 'rect',
  shapeCircle: 'circle',
  capacity: 'Capacity: {count}',
  position: 'Position: ({x}, {y})',
  hint: 'Drag tables to position them. Changes are not saved until you click "Save layout".',
});
