package expo.modules.downloads

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise
import android.os.Environment
import android.os.storage.StorageManager
import android.content.Context
import android.content.ContentValues
import android.content.ContentUris
import android.content.Intent
import android.os.Build
import android.provider.MediaStore
import android.net.Uri
import java.io.File
import java.net.URL
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

class ReactNativeDownloadsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: error("React context is not available")

  private fun backupDirectory() = requireNotNull(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS))

  private fun backups(): Map<String, Uri> {
    if (Build.VERSION.SDK_INT < 29) {
      return backupDirectory().listFiles().orEmpty().filter {
        it.isFile && it.name.startsWith("lumen-backup-") && it.extension == "json"
      }.associate { it.name to Uri.fromFile(it) }
    }
    val result = mutableMapOf<String, Uri>()
    val collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI
    context.contentResolver.query(collection, arrayOf("_id", "_display_name"),
      "_display_name LIKE ? AND owner_package_name = ?", arrayOf("lumen-backup-%.json", context.packageName),
      "date_added DESC")?.use { cursor ->
      while (cursor.moveToNext()) {
        result.putIfAbsent(cursor.getString(1), ContentUris.withAppendedId(collection, cursor.getLong(0)))
      }
    }
    return result
  }

  override fun definition() = ModuleDefinition {
    AsyncFunction("hasDocumentPicker") { write: Boolean ->
      val intent = if (write) Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
        else Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
      val component = intent.resolveActivity(context.packageManager)
      component != null && !component.packageName.endsWith(".frameworkpackagestubs")
    }

    AsyncFunction("saveBackup") { name: String, data: String ->
      require(name.matches(Regex("lumen-backup-[0-9-]+[.]json")))
      val unique = name.removeSuffix(".json") + "-" + UUID.randomUUID().toString().take(8) + ".json"
      if (Build.VERSION.SDK_INT < 29) {
        val file = File(backupDirectory(), unique)
        check(file.createNewFile())
        try { file.writeText(data) } catch (e: Exception) { file.delete(); throw e }
        file.absolutePath
      } else {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
          put(MediaStore.MediaColumns.DISPLAY_NAME, unique)
          put(MediaStore.MediaColumns.MIME_TYPE, "application/json")
          put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val uri = requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values))
        try {
          requireNotNull(resolver.openOutputStream(uri)).bufferedWriter().use { it.write(data) }
          values.clear()
          values.put(MediaStore.MediaColumns.IS_PENDING, 0)
          check(resolver.update(uri, values, null, null) == 1)
        } catch (e: Exception) {
          resolver.delete(uri, null, null)
          throw e
        }
        Environment.DIRECTORY_DOWNLOADS + "/" + unique
      }
    }

    AsyncFunction("listBackups") { backups().keys.toList() }

    AsyncFunction("readBackup") { name: String ->
      val uri = requireNotNull(backups()[name])
      val resolver = context.contentResolver
      resolver.openAssetFileDescriptor(uri, "r").use { descriptor ->
        require(requireNotNull(descriptor).length in 1L..33554432L)
      }
      requireNotNull(resolver.openInputStream(uri)).bufferedReader().use { it.readText() }
    }
    Name("ReactNativeDownloads")

    Function("getDownloadsDirectories") {
      val context = appContext.reactContext ?: throw Exception("React context is not available")
      val result = mutableListOf<Map<String, Any>>()

      val dirs = context.getExternalFilesDirs(null)

      dirs.forEach { file: File? ->
        file?.let { it: File ->
          val rootPath = it.absolutePath.substringBefore("/Android/")
          val isRemovable = Environment.isExternalStorageRemovable(it)
          val isPrimary = Environment.isExternalStorageEmulated(it)

          result.add(
            mapOf(
              "rootPath" to rootPath,
              "downloadsPath" to "$rootPath/${Environment.DIRECTORY_DOWNLOADS}",
              "isRemovable" to isRemovable,
              "isPrimary" to isPrimary
            )
          )
        }
      }

      result
    }
  }
}
