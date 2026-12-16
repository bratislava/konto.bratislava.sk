import { getFormDefinitionBySlug } from '@konto-shared/forms/definitions/getFormDefinitionBySlug'
import {
  VersionCompareContinueAction,
  versionCompareContinueAction,
} from '@konto-shared/forms/versioning/version-compare'
import { isAxiosError } from 'axios'
import { GetFormResponseDtoStateEnum } from 'openapi-clients/forms'

import { formsClient } from '@/src/clients/forms'
import { strapiClient } from '@/src/clients/graphql-strapi'
import { FormWithSentPageFragment, GeneralQuery } from '@/src/clients/graphql-strapi/api'
import { makeClientFormDefinition } from '@/src/components/forms/clientFormDefinitions'
import FormPage, { FormPageProps } from '@/src/components/forms/FormPage'
import { GeneralContextProvider } from '@/src/components/logic/GeneralContextProvider'
import { SsrAuthProviderHOC } from '@/src/components/logic/SsrAuthContext'
import SeoHead from '@/src/components/simple-components/SeoHead'
import { environment } from '@/src/environment'
import { amplifyGetServerSideProps } from '@/src/frontend/utils/amplifyServer'
import { handleEmbeddedFormRequest } from '@/src/frontend/utils/embeddedFormsHelpers'
import { getDefaultFormDataForFormDefinition } from '@/src/frontend/utils/getDefaultFormDataForFormDefinition'
import { getInitialSummaryJson } from '@/src/frontend/utils/getInitialSummaryJson'
import { redirectQueryParam } from '@/src/frontend/utils/queryParamRedirect'
import { slovakServerSideTranslations } from '@/src/frontend/utils/slovakServerSideTranslations'
import type { GlobalAppProps } from '@/src/pages/_app'
import { ROUTES } from '@/src/utils/routes'

const fetchStrapiForm = async (
  slug: string,
): Promise<FormWithSentPageFragment | null | undefined> => {
  const result = await strapiClient.FormWithSentPageBySlug({ slug })

  return result.forms[0]
}

type Params = {
  slug: string
  id: string
}

type Props = FormPageProps & GlobalAppProps & { general: GeneralQuery }

export const getServerSideProps = amplifyGetServerSideProps<Props, Params>(
  async ({ context, fetchAuthSession, isSignedIn }) => {
    const nonce = context.req.headers['x-nonce'] as string | undefined // TODO type

    if (!context.params) {
      return { notFound: true }
    }

    const { slug, id: formId } = context.params
    const serverFormDefinition = getFormDefinitionBySlug(slug)
    if (!serverFormDefinition) {
      return { notFound: true }
    }

    try {
      // These promises cannot be run in parallel because the redirects in catch blocks depends on the error response of the first promise.
      const { data: form } = await formsClient.formsControllerGetForm(formId, {
        authStrategy: 'authOrGuestWithToken',
        getSsrAuthSession: fetchAuthSession,
      })
      if (
        !form ||
        /* If there wouldn't be this check it would be possible to open the page with any slug in the URL. */
        form.formDefinitionSlug !== slug
      ) {
        return { notFound: true }
      }

      const [general, { data: files }, strapiForm] = await Promise.all([
        strapiClient.General(),
        formsClient.filesControllerGetFilesStatusByForm(formId, {
          authStrategy: 'authOrGuestWithToken',
          getSsrAuthSession: fetchAuthSession,
        }),
        fetchStrapiForm(slug),
      ])

      const initialFormSent = form.state !== GetFormResponseDtoStateEnum.Draft
      const { success: embeddedSuccess, isEmbedded } = handleEmbeddedFormRequest(
        serverFormDefinition,
        context,
      )
      if (!embeddedSuccess) {
        return { notFound: true }
      }
      const initialFormDataJson =
        form.formDataJson ?? getDefaultFormDataForFormDefinition(serverFormDefinition)

      return {
        props: {
          general,
          nonce,
          formServerContext: {
            formDefinition: makeClientFormDefinition(serverFormDefinition),
            formId,
            initialFormDataJson,
            initialServerFiles: files,
            initialSignature: form.formSignature ?? null,
            initialFormSent,
            initialSummaryJson: getInitialSummaryJson(
              context.query,
              serverFormDefinition,
              initialFormDataJson,
            ),
            formMigrationRequired: form.requiresMigration,
            isEmbedded,
            strapiForm: strapiForm ?? null,
            versionCompareContinueAction: environment.featureToggles.versioning
              ? versionCompareContinueAction({
                  currentVersion: form.jsonVersion,
                  latestVersion: serverFormDefinition.jsonVersion,
                })
              : VersionCompareContinueAction.None,
          },
          appProps: {
            externallyEmbedded: isEmbedded,
          },
          ...(await slovakServerSideTranslations()),
        },
      }
    } catch (error) {
      if (isAxiosError(error)) {
        const is401 = error.response?.status === 401
        const is403 = error.response?.status === 403
        const is404 = error.response?.status === 404

        // If logged in user receives 403 for his/her form it's not theirs.
        if (is404 || (is403 && isSignedIn)) {
          return { notFound: true }
        }
        // If logged out user receives 403 for his/her form it might be theirs.
        if (is401 || (is403 && !isSignedIn)) {
          return {
            redirect: {
              destination: `${ROUTES.LOGIN}?${redirectQueryParam}=${encodeURIComponent(
                context.resolvedUrl,
              )}`,
              permanent: false,
            },
          }
        }
      }

      throw error
    }
  },
)

const MunicipalServicesFormDetailPage = ({ general, formServerContext, ...props }: Props) => {
  const title = formServerContext.formDefinition.title

  return (
    <GeneralContextProvider general={general}>
      <>
        <SeoHead title={title} />

        <FormPage formServerContext={formServerContext} {...props} />
      </>
    </GeneralContextProvider>
  )
}

export default SsrAuthProviderHOC(MunicipalServicesFormDetailPage)
