import { FileUploadUiOptions } from '@konto-shared/forms/generator/uiOptionsTypes'
import { WidgetProps } from '@rjsf/utils'
import React from 'react'

import { useFormFileUpload } from '@/src/components/forms/useFormFileUpload'
import Upload from '@/src/components/widget-components/Upload/Upload'
import WidgetWrapper from '@/src/components/widget-wrappers/WidgetWrapper'

interface FileUploadMultipleWidgetRJSFProps extends WidgetProps {
  options: FileUploadUiOptions
  value: string[] | undefined
  onChange: (value?: string[]) => void
}

const FileUploadMultipleWidgetRJSF = ({
  id,
  options,
  label,
  required,
  value,
  disabled,
  onChange,
  rawErrors,
  readonly,
}: FileUploadMultipleWidgetRJSFProps) => {
  const {
    sizeLimit,
    accept,
    helptext,
    helptextMarkdown,
    helptextFooter,
    helptextFooterMarkdown,
    type = 'button',
    className,
    size,
    labelSize,
    slotId,
  } = options

  const supportedFormats = accept?.split(',')
  const constraints = { supportedFormats, maxFileSize: sizeLimit }

  const formFileUpload = useFormFileUpload()

  const handleUpload = (files: File[]) => {
    const ids = formFileUpload.uploadFiles(files, slotId, constraints)
    if (ids.length === 0) {
      return
    }

    onChange([...(value ?? []), ...ids])
  }

  const handleFileRemove = (fileId: string) => {
    if (!value) {
      return
    }

    onChange(value.filter((valueInner) => valueInner !== fileId))
    formFileUpload.removeFiles([fileId])
  }

  const handleFileRetry = (fileId: string) => {
    const newId = formFileUpload.retryFile(fileId, constraints)
    if (!newId || !value) {
      return
    }

    // Replaces the old id with the new one.
    onChange(value.map((valueInner) => (valueInner === fileId ? newId : valueInner)))
  }

  return (
    <WidgetWrapper id={id} options={options} className="w-full">
      <Upload
        value={value}
        errorMessage={rawErrors}
        type={type}
        label={label}
        isRequired={required}
        multiple
        className={className}
        helptext={helptext}
        helptextMarkdown={helptextMarkdown}
        helptextFooter={helptextFooter}
        helptextFooterMarkdown={helptextFooterMarkdown}
        sizeLimit={sizeLimit}
        supportedFormats={supportedFormats}
        isDisabled={disabled || readonly}
        onUpload={handleUpload}
        onFileRemove={handleFileRemove}
        onFileRetry={handleFileRetry}
        onFileDownload={formFileUpload.downloadFile}
        getFileInfoById={formFileUpload.getFileInfoById}
        size={size}
        labelSize={labelSize}
        displayOptionalLabel
      />
    </WidgetWrapper>
  )
}

export default FileUploadMultipleWidgetRJSF
