import { BusinessRuleViolation } from '../../../shared/domain/errors/business-rule-violation.js';

export class CollectionRunInProgress extends BusinessRuleViolation {
  constructor() {
    super(
      'collection-run-in-progress',
      'Another collection run is still in progress. Try again when it finishes.',
    );
  }
}
