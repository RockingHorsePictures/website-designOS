import * as migration_20260913_090945_initial from './20260913_090945_initial';
import * as migration_20260913_101024_typography from './20260913_101024_typography';
import * as migration_20260913_102714_brand_assets from './20260913_102714_brand_assets';
import * as migration_20260913_103239_font_weight_range from './20260913_103239_font_weight_range';
import * as migration_20260913_115655_publishing_locks from './20260913_115655_publishing_locks';
import * as migration_20260913_184614_ai_reader from './20260913_184614_ai_reader';
import * as migration_20260929_204851_sections_forms_answer_engines from './20260929_204851_sections_forms_answer_engines';
import * as migration_20260930_000010_blog_forms_blocks_access from './20260930_000010_blog_forms_blocks_access';
import * as migration_20260930_000113_localization from './20260930_000113_localization';
import * as migration_20260930_230214_custom_order from './20260930_230214_custom_order';
import * as migration_20260930_230410_remove_numeric_order from './20260930_230410_remove_numeric_order';
import * as migration_20261001_162112_ai_live_editing from './20261001_162112_ai_live_editing';
import * as migration_20261002_090712_media_folders from './20261002_090712_media_folders';
import * as migration_20261215_155413_payload_3_96 from './20261215_155413_payload_3_96';
import * as migration_20261215_170000_api_keys_ai_only from './20261215_170000_api_keys_ai_only';
import * as migration_20261215_173540_storage_object_key from './20261215_173540_storage_object_key';
import * as migration_20261215_180000_ai_request_ids from './20261215_180000_ai_request_ids';
import * as migration_20261215_190000_ai_connect_requester from './20261215_190000_ai_connect_requester';
import * as migration_20261215_200000_preview_access from './20261215_200000_preview_access';
import * as migration_20261215_220427_two_factor from './20261215_220427_two_factor';
import * as migration_20261215_225745_audit_log from './20261215_225745_audit_log';
import * as migration_20261215_231423_sessions from './20261215_231423_sessions';
import * as migration_20261215_232520_security_alerts from './20261215_232520_security_alerts';
import * as migration_20261215_233359_ai_key_expiry from './20261215_233359_ai_key_expiry';
import * as migration_20261215_234811_enquiry_retention from './20261215_234811_enquiry_retention';
import * as migration_20261216_081709_release_designos_version from './20261216_081709_release_designos_version';
import * as migration_20261216_102012_scheduled_publish from './20261216_102012_scheduled_publish';
import * as migration_20261216_103503_lock_controls from './20261216_103503_lock_controls';
import * as migration_20261216_130215_language_edits from './20261216_130215_language_edits';
import * as migration_20261216_144130_nav_menus from './20261216_144130_nav_menus';
import * as migration_20261216_145510_form_keys from './20261216_145510_form_keys';
import * as migration_20261216_151334_enquiry_questions from './20261216_151334_enquiry_questions';
import * as migration_20261216_152502_enquiry_export from './20261216_152502_enquiry_export';
import * as migration_20261216_163638_theme_border_contrast from './20261216_163638_theme_border_contrast';
import * as migration_20261216_171826_roles_contributor_reviewer from './20261216_171826_roles_contributor_reviewer';
import * as migration_20261216_173610_notifications_seen from './20261216_173610_notifications_seen';
import * as migration_20261216_182356_audit_find_replace from './20261216_182356_audit_find_replace';
import * as migration_20261216_200000_activity_log from './20261216_200000_activity_log';
import * as migration_20261216_210000_ai_change_batches from './20261216_210000_ai_change_batches';
import * as migration_20261216_220000_tour_completed from './20261216_220000_tour_completed';
import * as migration_20261216_230000_preview_comments from './20261216_230000_preview_comments';
import * as migration_20261216_234544_media_placeholder_social from './20261216_234544_media_placeholder_social';
import * as migration_20261217_004727_font_metrics from './20261217_004727_font_metrics';
import * as migration_20261217_064435_interface_text from './20261217_064435_interface_text';
import * as migration_20261217_072903_script_slots from './20261217_072903_script_slots';
import * as migration_20261217_075207_team_slugs from './20261217_075207_team_slugs';
import * as migration_20261217_081610_nested_pages from './20261217_081610_nested_pages';
import * as migration_20261217_095519_theme_dark_colours from './20261217_095519_theme_dark_colours';
import * as migration_20261217_104531_schedule_refresh_job from './20261217_104531_schedule_refresh_job';
import * as migration_20261217_112306_entity_graph from './20261217_112306_entity_graph';
import * as migration_20261217_114058_review_freshness from './20261217_114058_review_freshness';
import * as migration_20261217_120923_citable_facts from './20261217_120923_citable_facts';
import * as migration_20261217_143652_site_health_runs from './20261217_143652_site_health_runs';
import * as migration_20261217_150054_measurements from './20261217_150054_measurements';
import * as migration_20261217_154628_search_data from './20261217_154628_search_data';
import * as migration_20261217_160000_backup_job_snapshot from './20261217_160000_backup_job_snapshot';
import * as migration_20261217_180000_optimise from './20261217_180000_optimise';
import * as migration_20261218_090000_error_log from './20261218_090000_error_log';
import * as migration_20261218_100000_backup_runs from './20261218_100000_backup_runs';
import * as migration_20261218_110000_runtime_tables from './20261218_110000_runtime_tables';
import * as migration_20261219_151354_update_access from './20261219_151354_update_access';

export const migrations = [
  {
    up: migration_20260913_090945_initial.up,
    down: migration_20260913_090945_initial.down,
    name: '20260913_090945_initial',
  },
  {
    up: migration_20260913_101024_typography.up,
    down: migration_20260913_101024_typography.down,
    name: '20260913_101024_typography',
  },
  {
    up: migration_20260913_102714_brand_assets.up,
    down: migration_20260913_102714_brand_assets.down,
    name: '20260913_102714_brand_assets',
  },
  {
    up: migration_20260913_103239_font_weight_range.up,
    down: migration_20260913_103239_font_weight_range.down,
    name: '20260913_103239_font_weight_range',
  },
  {
    up: migration_20260913_115655_publishing_locks.up,
    down: migration_20260913_115655_publishing_locks.down,
    name: '20260913_115655_publishing_locks',
  },
  {
    up: migration_20260913_184614_ai_reader.up,
    down: migration_20260913_184614_ai_reader.down,
    name: '20260913_184614_ai_reader',
  },
  {
    up: migration_20260929_204851_sections_forms_answer_engines.up,
    down: migration_20260929_204851_sections_forms_answer_engines.down,
    name: '20260929_204851_sections_forms_answer_engines',
  },
  {
    up: migration_20260930_000010_blog_forms_blocks_access.up,
    down: migration_20260930_000010_blog_forms_blocks_access.down,
    name: '20260930_000010_blog_forms_blocks_access',
  },
  {
    up: migration_20260930_000113_localization.up,
    down: migration_20260930_000113_localization.down,
    name: '20260930_000113_localization',
  },
  {
    up: migration_20260930_230214_custom_order.up,
    down: migration_20260930_230214_custom_order.down,
    name: '20260930_230214_custom_order',
  },
  {
    up: migration_20260930_230410_remove_numeric_order.up,
    down: migration_20260930_230410_remove_numeric_order.down,
    name: '20260930_230410_remove_numeric_order',
  },
  {
    up: migration_20261001_162112_ai_live_editing.up,
    down: migration_20261001_162112_ai_live_editing.down,
    name: '20261001_162112_ai_live_editing',
  },
  {
    up: migration_20261002_090712_media_folders.up,
    down: migration_20261002_090712_media_folders.down,
    name: '20261002_090712_media_folders',
  },
  {
    up: migration_20261215_155413_payload_3_96.up,
    down: migration_20261215_155413_payload_3_96.down,
    name: '20261215_155413_payload_3_96',
  },
  {
    up: migration_20261215_170000_api_keys_ai_only.up,
    down: migration_20261215_170000_api_keys_ai_only.down,
    name: '20261215_170000_api_keys_ai_only',
  },
  {
    up: migration_20261215_173540_storage_object_key.up,
    down: migration_20261215_173540_storage_object_key.down,
    name: '20261215_173540_storage_object_key',
  },
  {
    up: migration_20261215_180000_ai_request_ids.up,
    down: migration_20261215_180000_ai_request_ids.down,
    name: '20261215_180000_ai_request_ids',
  },
  {
    up: migration_20261215_190000_ai_connect_requester.up,
    down: migration_20261215_190000_ai_connect_requester.down,
    name: '20261215_190000_ai_connect_requester',
  },
  {
    up: migration_20261215_200000_preview_access.up,
    down: migration_20261215_200000_preview_access.down,
    name: '20261215_200000_preview_access',
  },
  {
    up: migration_20261215_220427_two_factor.up,
    down: migration_20261215_220427_two_factor.down,
    name: '20261215_220427_two_factor',
  },
  {
    up: migration_20261215_225745_audit_log.up,
    down: migration_20261215_225745_audit_log.down,
    name: '20261215_225745_audit_log',
  },
  {
    up: migration_20261215_231423_sessions.up,
    down: migration_20261215_231423_sessions.down,
    name: '20261215_231423_sessions',
  },
  {
    up: migration_20261215_232520_security_alerts.up,
    down: migration_20261215_232520_security_alerts.down,
    name: '20261215_232520_security_alerts',
  },
  {
    up: migration_20261215_233359_ai_key_expiry.up,
    down: migration_20261215_233359_ai_key_expiry.down,
    name: '20261215_233359_ai_key_expiry',
  },
  {
    up: migration_20261215_234811_enquiry_retention.up,
    down: migration_20261215_234811_enquiry_retention.down,
    name: '20261215_234811_enquiry_retention',
  },
  {
    up: migration_20261216_081709_release_designos_version.up,
    down: migration_20261216_081709_release_designos_version.down,
    name: '20261216_081709_release_designos_version',
  },
  {
    up: migration_20261216_102012_scheduled_publish.up,
    down: migration_20261216_102012_scheduled_publish.down,
    name: '20261216_102012_scheduled_publish',
  },
  {
    up: migration_20261216_103503_lock_controls.up,
    down: migration_20261216_103503_lock_controls.down,
    name: '20261216_103503_lock_controls',
  },
  {
    up: migration_20261216_130215_language_edits.up,
    down: migration_20261216_130215_language_edits.down,
    name: '20261216_130215_language_edits',
  },
  {
    up: migration_20261216_144130_nav_menus.up,
    down: migration_20261216_144130_nav_menus.down,
    name: '20261216_144130_nav_menus',
  },
  {
    up: migration_20261216_145510_form_keys.up,
    down: migration_20261216_145510_form_keys.down,
    name: '20261216_145510_form_keys',
  },
  {
    up: migration_20261216_151334_enquiry_questions.up,
    down: migration_20261216_151334_enquiry_questions.down,
    name: '20261216_151334_enquiry_questions',
  },
  {
    up: migration_20261216_152502_enquiry_export.up,
    down: migration_20261216_152502_enquiry_export.down,
    name: '20261216_152502_enquiry_export',
  },
  {
    up: migration_20261216_163638_theme_border_contrast.up,
    down: migration_20261216_163638_theme_border_contrast.down,
    name: '20261216_163638_theme_border_contrast',
  },
  {
    up: migration_20261216_171826_roles_contributor_reviewer.up,
    down: migration_20261216_171826_roles_contributor_reviewer.down,
    name: '20261216_171826_roles_contributor_reviewer',
  },
  {
    up: migration_20261216_173610_notifications_seen.up,
    down: migration_20261216_173610_notifications_seen.down,
    name: '20261216_173610_notifications_seen',
  },
  {
    up: migration_20261216_182356_audit_find_replace.up,
    down: migration_20261216_182356_audit_find_replace.down,
    name: '20261216_182356_audit_find_replace',
  },
  {
    up: migration_20261216_200000_activity_log.up,
    down: migration_20261216_200000_activity_log.down,
    name: '20261216_200000_activity_log',
  },
  {
    up: migration_20261216_210000_ai_change_batches.up,
    down: migration_20261216_210000_ai_change_batches.down,
    name: '20261216_210000_ai_change_batches',
  },
  {
    up: migration_20261216_220000_tour_completed.up,
    down: migration_20261216_220000_tour_completed.down,
    name: '20261216_220000_tour_completed',
  },
  {
    up: migration_20261216_230000_preview_comments.up,
    down: migration_20261216_230000_preview_comments.down,
    name: '20261216_230000_preview_comments',
  },
  {
    up: migration_20261216_234544_media_placeholder_social.up,
    down: migration_20261216_234544_media_placeholder_social.down,
    name: '20261216_234544_media_placeholder_social',
  },
  {
    up: migration_20261217_004727_font_metrics.up,
    down: migration_20261217_004727_font_metrics.down,
    name: '20261217_004727_font_metrics',
  },
  {
    up: migration_20261217_064435_interface_text.up,
    down: migration_20261217_064435_interface_text.down,
    name: '20261217_064435_interface_text',
  },
  {
    up: migration_20261217_072903_script_slots.up,
    down: migration_20261217_072903_script_slots.down,
    name: '20261217_072903_script_slots',
  },
  {
    up: migration_20261217_075207_team_slugs.up,
    down: migration_20261217_075207_team_slugs.down,
    name: '20261217_075207_team_slugs',
  },
  {
    up: migration_20261217_081610_nested_pages.up,
    down: migration_20261217_081610_nested_pages.down,
    name: '20261217_081610_nested_pages',
  },
  {
    up: migration_20261217_095519_theme_dark_colours.up,
    down: migration_20261217_095519_theme_dark_colours.down,
    name: '20261217_095519_theme_dark_colours',
  },
  {
    up: migration_20261217_104531_schedule_refresh_job.up,
    down: migration_20261217_104531_schedule_refresh_job.down,
    name: '20261217_104531_schedule_refresh_job',
  },
  {
    up: migration_20261217_112306_entity_graph.up,
    down: migration_20261217_112306_entity_graph.down,
    name: '20261217_112306_entity_graph',
  },
  {
    up: migration_20261217_114058_review_freshness.up,
    down: migration_20261217_114058_review_freshness.down,
    name: '20261217_114058_review_freshness',
  },
  {
    up: migration_20261217_120923_citable_facts.up,
    down: migration_20261217_120923_citable_facts.down,
    name: '20261217_120923_citable_facts',
  },
  {
    up: migration_20261217_143652_site_health_runs.up,
    down: migration_20261217_143652_site_health_runs.down,
    name: '20261217_143652_site_health_runs',
  },
  {
    up: migration_20261217_150054_measurements.up,
    down: migration_20261217_150054_measurements.down,
    name: '20261217_150054_measurements',
  },
  {
    up: migration_20261217_154628_search_data.up,
    down: migration_20261217_154628_search_data.down,
    name: '20261217_154628_search_data',
  },
  {
    up: migration_20261217_160000_backup_job_snapshot.up,
    down: migration_20261217_160000_backup_job_snapshot.down,
    name: '20261217_160000_backup_job_snapshot',
  },
  {
    up: migration_20261217_180000_optimise.up,
    down: migration_20261217_180000_optimise.down,
    name: '20261217_180000_optimise',
  },
  {
    up: migration_20261218_090000_error_log.up,
    down: migration_20261218_090000_error_log.down,
    name: '20261218_090000_error_log',
  },
  {
    up: migration_20261218_100000_backup_runs.up,
    down: migration_20261218_100000_backup_runs.down,
    name: '20261218_100000_backup_runs',
  },
  {
    up: migration_20261218_110000_runtime_tables.up,
    down: migration_20261218_110000_runtime_tables.down,
    name: '20261218_110000_runtime_tables',
  },
  {
    up: migration_20261219_151354_update_access.up,
    down: migration_20261219_151354_update_access.down,
    name: '20261219_151354_update_access'
  },
];
