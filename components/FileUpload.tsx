'use client';

import { useState, useCallback } from 'react';
import { Upload, FileText, X } from 'lucide-react';
import { Card } from './ui/card';
import { cn } from '@/lib/utils';

const NOT_CSV_MESSAGE =
  "That doesn't look like a CSV file. Please choose a file ending in .csv.";

// Check the file name, not the MIME type: browsers report CSV files as
// text/csv, application/vnd.ms-excel, or nothing at all.
function isCsvFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.csv');
}

interface FileUploadProps {
  onFileSelect: (file: File) => void;
  disabled?: boolean;
}

export function FileUpload({ onFileSelect, disabled = false }: FileUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (!disabled) {
      setIsDragging(true);
    }
  }, [disabled]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    if (disabled) return;

    const files = Array.from(e.dataTransfer.files);
    const csvFile = files.find(isCsvFile);

    if (csvFile) {
      setFileError(null);
      setSelectedFile(csvFile);
      onFileSelect(csvFile);
    } else {
      setFileError(NOT_CSV_MESSAGE);
    }
  }, [disabled, onFileSelect]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (isCsvFile(file)) {
      setFileError(null);
      setSelectedFile(file);
      onFileSelect(file);
    } else {
      setFileError(NOT_CSV_MESSAGE);
      // Reset so picking the same file again still fires a change event.
      e.target.value = '';
    }
  }, [onFileSelect]);

  const clearFile = useCallback(() => {
    setSelectedFile(null);
    setFileError(null);
  }, []);

  return (
    <Card
      className={cn(
        'relative border-2 border-dashed transition-all',
        isDragging && 'border-primary bg-primary/5',
        disabled && 'opacity-50 cursor-not-allowed',
        !disabled && !isDragging && 'hover:border-primary/50'
      )}
    >
      <div
        className="p-8 text-center"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {selectedFile ? (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-3">
              <FileText className="w-10 h-10 text-primary" aria-hidden="true" />
              <div className="text-left">
                <p className="font-medium">{selectedFile.name}</p>
                <p className="text-sm text-muted-foreground">
                  {(selectedFile.size / 1024).toFixed(1)} KB
                </p>
              </div>
              {!disabled && (
                <button
                  type="button"
                  onClick={clearFile}
                  className="p-1 hover:bg-muted rounded transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  title="Remove file"
                  aria-label="Remove file"
                >
                  <X className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <Upload className="w-12 h-12 mx-auto mb-4 text-muted-foreground" aria-hidden="true" />
            <h3 className="text-lg font-semibold mb-2">Upload Your Transactions</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Drag and drop your transaction CSV file here, or click to browse
            </p>
            <input
              type="file"
              accept=".csv"
              onChange={handleFileInput}
              disabled={disabled}
              className="peer sr-only"
              id="file-input"
            />
            <label
              htmlFor="file-input"
              className={cn(
                'inline-block px-4 py-2 bg-primary text-primary-foreground rounded-md transition-colors cursor-pointer',
                'peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-card',
                !disabled && 'hover:bg-primary/90',
                disabled && 'cursor-not-allowed'
              )}
            >
              Choose File
            </label>
            <p className="text-xs text-muted-foreground mt-4">
              Your data stays in your browser - nothing is uploaded to a server
            </p>
          </>
        )}
        {fileError && (
          <p role="alert" className="mt-4 text-sm font-medium text-destructive">
            {fileError}
          </p>
        )}
      </div>
    </Card>
  );
}

