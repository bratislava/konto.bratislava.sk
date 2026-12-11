import { FileUploadUiOptions } from '@konto-shared/forms/generator/uiOptionsTypes'
import { WidgetProps } from '@rjsf/utils'
import React from 'react'

import { useFormFileUpload } from '@/src/components/forms/useFormFileUpload'
import Upload from '@/src/components/widget-components/Upload/Upload'
import WidgetWrapper from '@/src/components/widget-wrappers/WidgetWrapper'

interface FileUploadWidgetRJSFProps extends WidgetProps {
  options: FileUploadUiOptions
  value: string | undefined
  onChange: (value?: string) => void
}

const FileUploadWidgetRJSF = ({
  id,
  options,
  label,
  required,
  value,
  disabled,
  onChange,
  rawErrors,
  readonly,
}: FileUploadWidgetRJSFProps) => {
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

    if (value) {
      formFileUpload.removeFiles([value])
    }
    onChange(ids[0])
  }

  const handleFileRemove = (fileId: string) => {
    onChange()
    formFileUpload.removeFiles([fileId])
  }

  const handleFileRetry = (fileId: string) => {
    const newId = formFileUpload.retryFile(fileId, constraints)
    if (newId) {
      onChange(newId)
    }
  }

  return (
    <WidgetWrapper id={id} options={options} className="w-full">
      <Upload
        value={value}
        errorMessage={rawErrors}
        type={type}
        label={label}
        isRequired={required}
        multiple={false}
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

export default FileUploadWidgetRJSF
