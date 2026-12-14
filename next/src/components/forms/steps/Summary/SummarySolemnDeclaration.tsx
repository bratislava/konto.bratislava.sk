import { Typography } from '@bratislava/component-library'
import { solemnDeclaration } from 'forms-shared/definitions/formSummaryTexts'
import { useTranslation } from 'next-i18next/pages'

const SummarySolemnDeclaration = () => {
  const { t } = useTranslation()

  return (
    <div>
      <Typography variant="h3" className="mb-4">
        {t('SummarySolemnDeclaration.title')}
      </Typography>
      <div className="rounded-[10px] bg-gray-50 p-4 lg:p-8">
        <Typography variant="p-small">{solemnDeclaration}</Typography>
      </div>
    </div>
  )
}

export default SummarySolemnDeclaration
