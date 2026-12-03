'use client';

import useSWR from 'swr';

export interface VendorUsageData {
  added:     number;
  limit:     number | null;
  remaining: number | null;
  isLimited: boolean;
  atLimit:   boolean;
  nearLimit: boolean;
  isLoading: boolean;
  isError:   boolean;
  mutate:    () => void;
}

const fetcher = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to fetch vendor usage');
  return res.json();
};

export function useVendorUsage(): VendorUsageData {
  const { data, error, mutate } = useSWR('/api/vendors/usage', fetcher, {
    refreshInterval: 0,
    revalidateOnFocus: true,
  });

  return {
    added:     data?.added ?? 0,
    limit:     data?.limit ?? null,
    remaining: data?.remaining ?? null,
    isLimited: data?.isLimited ?? false,
    atLimit:   data?.atLimit ?? false,
    nearLimit: data?.nearLimit ?? false,
    isLoading: !data && !error,
    isError:   !!error,
    mutate,
  };
}
