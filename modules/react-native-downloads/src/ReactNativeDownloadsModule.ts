import { NativeModule, requireNativeModule } from 'expo';

import { DownloadDirectory } from './ReactNativeDownloads';

declare class ReactNativeDownloadsModule extends NativeModule {
  hasDocumentPicker(write: boolean): Promise<boolean>;
  saveBackup(name: string, data: string): Promise<string>;
  listBackups(): Promise<string[]>;
  readBackup(name: string): Promise<string>;
  getDownloadsDirectories(): DownloadDirectory[];
}

export default requireNativeModule<ReactNativeDownloadsModule>('ReactNativeDownloads');
