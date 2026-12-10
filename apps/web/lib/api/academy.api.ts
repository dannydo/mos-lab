import { academyCampaignsApi } from './academy/campaigns.api';
import { academySalesCoreApi } from './academy/sales-core.api';
import { academySimulationApi } from './academy/simulation.api';
import { academyStudentsAndTaxonomyApi } from './academy/students-and-taxonomy.api';
import { academyWorkshopOperationsApi } from './academy/workshop-operations.api';
import { academyWorkshopSetupApi } from './academy/workshop-setup.api';
import { academyWorkshopsPublicApi } from './academy/workshops-public.api';

export const academyApi = {
  academySales: {
    ...academySalesCoreApi,
    ...academyStudentsAndTaxonomyApi,
    simulation: academySimulationApi,
    workshops: {
      ...academyWorkshopSetupApi,
      ...academyWorkshopOperationsApi,
    },
    campaigns: academyCampaignsApi,
  },
  academyWorkshopsPublic: academyWorkshopsPublicApi,
};
