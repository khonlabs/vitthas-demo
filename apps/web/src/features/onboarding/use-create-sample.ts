import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '~/lib/api'

/** Creates the sample data, replacing the old set if there is one, then goes to the waiting page. */
export const useCreateSample = (organizationId: string) =>
  useMutation({
    mutationFn: () => api.createSample(organizationId),
    // Full reload: the new set has the same address as the old one, so no old data may stay in memory
    onSuccess: ({ slug }) => window.location.assign(`/projects/${slug}/preparing`),
    onError: (error) => toast.error(error.message),
  })
