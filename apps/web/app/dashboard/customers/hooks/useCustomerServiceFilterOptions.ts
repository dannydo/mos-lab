import { useEffect, useState } from 'react';
import {
  CustomerComboPackageOption,
  CustomerServiceFilterCategory,
  CustomerServiceFilterOption,
} from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';

/** Loads the catalog choices (services, lash families, and combo packages) for customer segmentation. */
export function useCustomerServiceFilterOptions() {
  const [serviceFilterOptions, setServiceFilterOptions] = useState<CustomerServiceFilterOption[]>([]);
  const [serviceFilterCategories, setServiceFilterCategories] = useState<CustomerServiceFilterCategory[]>([]);
  const [comboPackageOptions, setComboPackageOptions] = useState<CustomerComboPackageOption[]>([]);
  const [serviceFilterOptionsLoading, setServiceFilterOptionsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const response = await apiClient.customers.getServiceFilterOptions();
        if (!cancelled) {
          setServiceFilterOptions(response.services);
          setServiceFilterCategories(response.categories);
          setComboPackageOptions(response.comboPackages || []);
        }
      } catch (error) {
        console.error('Failed to load customer service filter options:', error);
        if (!cancelled) {
          setServiceFilterOptions([]);
          setServiceFilterCategories([]);
          setComboPackageOptions([]);
        }
      } finally {
        if (!cancelled) setServiceFilterOptionsLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    serviceFilterOptions,
    serviceFilterCategories,
    comboPackageOptions,
    serviceFilterOptionsLoading,
  };
}
