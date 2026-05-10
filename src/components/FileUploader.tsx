import { useRef, useState } from "react";

type FileUploaderProps = {
  onFileSelected: (file: File) => void;
};

const FileUploader = ({ onFileSelected }: FileUploaderProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) {
      return;
    }

    onFileSelected(files[0]);
  };

  return (
    <div
      className={`uploader ${dragActive ? "is-dragging" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(event) => {
        event.preventDefault();
        setDragActive(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragActive(false);
        handleFiles(event.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        className="uploader-input"
        type="file"
        accept=".pdf,.docx,.md,.markdown,.txt"
        onChange={(event) => handleFiles(event.target.files)}
      />
      <div className="uploader-inner">
        <div className="uploader-title">拖拽文档到此处</div>
        <div className="uploader-subtitle">
          支持 PDF、DOCX、Markdown、TXT
        </div>
        <button
          type="button"
          className="uploader-button"
          onClick={() => inputRef.current?.click()}
        >
          选择文件
        </button>
      </div>
    </div>
  );
};

export default FileUploader;
