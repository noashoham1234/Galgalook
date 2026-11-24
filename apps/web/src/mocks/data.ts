/**
 * Demo data for the in-browser mock API. The generator lives in the shared
 * package so the database seed (apps/api) produces exactly the same dataset.
 */
export {
  createDemoData as createMockDb,
  DEMO_ACTOR,
  departmentLocationId,
  MOCK_REFERENCE_DATE,
  MOVE_REASONS,
  type DemoData as MockDb,
} from '@galgalook/shared/demo';
