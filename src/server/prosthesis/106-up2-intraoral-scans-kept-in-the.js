/* ---- up2: intraoral scans kept in the patient file (lab_file rows with lab='' + plan), listed, attached to a lab order without a new upload ---- */
const UP2_EXT = /\.(stl|ply|obj|zip|rar|7z|dcm|3oxz|constructioninfo)$/i;
/* labFile for patient-file scans (begin without lid + pid, chunk / del of such a file, plist, attach): merged into its definition (lab/148) */

