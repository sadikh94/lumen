import ReactNativeDownloadsModule from './ReactNativeDownloadsModule';

export interface DownloadDirectory {
  rootPath: string;
  downloadsPath: string;
  isRemovable: boolean;
  isPrimary: boolean;
}

class ReactNativeDownloads {
  hasDocumentPicker = (write: boolean) => ReactNativeDownloadsModule.hasDocumentPicker(write);
  saveBackup = (name: string, data: string) => ReactNativeDownloadsModule.saveBackup(name, data);
  listBackups = () => ReactNativeDownloadsModule.listBackups();
  readBackup = (name: string) => ReactNativeDownloadsModule.readBackup(name);

  getDownloadsDirectories(): DownloadDirectory[] {
    return ReactNativeDownloadsModule.getDownloadsDirectories();
  }

  getDefaultDownloadDirectory(): string | null {
    const directories = this.getDownloadsDirectories();

    return directories.find(dir => dir.isPrimary)?.downloadsPath || null;
  }
}

export const reactNativeDownloads = new ReactNativeDownloads();
