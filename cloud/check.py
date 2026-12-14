"""Bounded offline Cloud gate, not a full corpus or hardware certification."""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
NODE_TESTS = (
    "test_output_close_guard.cjs",
    "test_youtube_profile.cjs",
    "test_youtube_engine_drain.cjs",
    "test_broadcast_capture.mjs",
    "test_broadcast_frame_cadence.mjs",
    "test_product_identity.cjs",
    "test_internal_updater.cjs",
    "test_ui_pack.cjs",
    "test_desktop_update_ui.cjs",
    "test_electron_test_isolation.cjs",
    "test_offline_worship.cjs",
    "test_isolated_electron_cleanup.cjs",
    "test_praise_id_aliases.cjs",
    "test_praise_classification.cjs",
    "test_praise_groups.cjs",
    "test_single_song.cjs",
    "test_parallel_catalog.cjs",
    "test_catalog_cache_activation.cjs",
    "test_catalog_index_activation.cjs",
    "test_initial_worship_reads.cjs",
    "test_praise_selection.cjs",
    "test_remote_core.mjs",
    "test_remote_pairing.mjs",
    "test_output_pairing.mjs",
    "test_output_registry.mjs",
    "test_remote_screen.mjs",
    "test_remote_theme.cjs",
    "test_remote_session.mjs",
    "test_union_subtitle_display.cjs",
    "test_linked_song_parallel_load.cjs",
    "test_draft_handoff.mjs",
    "test_audio_db_only.cjs",
    "test_unlinked_praise_create.cjs",
    "test_server_state.mjs",
    "test_editor_draft_merge.mjs",
    "test_editor_draft_recovery.cjs",
    "test_save_input_retention.cjs",
    "test_server_storage.cjs",
    "test_disclosure_state.cjs",
    "test_legacy_state.mjs",
    "test_worship_store.mjs",
    "test_worship_atomic_client.mjs",
    "test_service_save_routing.mjs",
    "test_inline_conflict_review.mjs",
    "test_domain_boundaries.cjs",
    "test_form_input_normalization.cjs",
    "test_worship_form_model.cjs",
    "test_worship_local_undo.cjs",
    "test_live_refresh_scheduler.cjs",
    "test_content_entry_refresh.cjs",
    "test_hymn_score_runtime.cjs",
    "test_hymn_intro_plan.cjs",
    "test_hymn_slide_estimates.cjs",
    "test_department_assignee_requests.cjs",
    "test_calendar_assignee_creation.cjs",
    "test_children_default_completion.cjs",
    "test_children_worship_template.cjs",
    "test_reusable_worship.cjs",
    "test_service_replacement_links.cjs",
    "test_bulletin_server_design.cjs",
    "test_bulletin_template_state.mjs",
    "test_children_order_defaults.mjs",
    "test_worship_template_preservation.cjs",
    "test_shared_offering_integrity.cjs",
    "test_music_fade_stop.cjs",
    "test_playback_transition_ownership.cjs",
    "test_union_hymn_score_guard.cjs",
    "test_scripture_lookup_render.cjs",
    "test_keynote_html.mjs",
    "test_keynote_html_attachment.mjs",
    "test_keynote_html_bridge.mjs",
    "test_keynote_browser_bridge.mjs",
    "test_keynote_browser_client.mjs",
    "test_keynote_desktop_bridge.cjs",
    "test_keynote_media_parts.mjs",
    "test_keynote_auto_import.mjs",
    "test_artifact_cleanup_policy.cjs",
    "test_app_runtime.cjs",
    "test_mp3_alignment.cjs",
    "test_precise_initial_play.cjs",
    "test_runtime_boundaries.cjs",
    "test_presenter_return.cjs",
    "test_output_fullscreen_close.cjs",
    "test_output_stop_recovery.cjs",
    "test_ui_icons.cjs",
    "test_bulletin.cjs",
    "test_bulletin_liturgy.cjs",
    "test_saved_bulletin_list.cjs",
    "test_bulletin_source_delta.cjs",
    "test_live_update.cjs",
    "test_bible_translation_sidebar.cjs",
    "test_scripture_packs.cjs",
    "test_shared_media_pack.cjs",
    "test_bible_catalog_order_20261016.cjs",
    "test_asv_reader_20261016.cjs",
    "test_worship_deleted_slot.cjs",
    "test_worship_slot_identity.cjs",
    "test_worship_slot_query.cjs",
    "test_setlist_period.cjs",
    "test_setlist_links.cjs",
    "test_setlist_leader_edit.cjs",
    "test_setlist_archive_loading.cjs",
    "test_song_timing.cjs",
    "test_independent_photo_timing.cjs",
    "test_children_version_audio.cjs",
    "test_scripture_preload_parallel.cjs",
    "test_worship_unchanged_save.mjs",
    "test_worship_read_parallel.cjs",
    # Offline unit tests that had drifted outside CI (registered 2026-12-06).
    "test_announcement_blank_lines.cjs",
    "test_authoritative_reader_20261016.cjs",
    "test_background_church_year.cjs",
    "test_bible_explicit_ranges.cjs",
    "test_bible_heading_reader.cjs",
    "test_bible_repair_cache_20261014.cjs",
    "test_bible_search_restore_20261015.cjs",
    "test_bsk_supplement_reader_20261016.mjs",
    "test_bulletin_persistence.cjs",
    "test_bulletin_template_storage.cjs",
    "test_circled_order_labels.cjs",
    "test_citation_reference_modes.cjs",
    "test_confession_content_state.cjs",
    "test_friday_dynamic_praise_slots.cjs",
    "test_friday_variant_scope.cjs",
    "test_inline_text.cjs",
    "test_legacy_bible_cache_purge_20261016.cjs",
    "test_linked_praise_hydration.cjs",
    "test_loading_batches.cjs",
    "test_lyric_whitespace_normalization.cjs",
    "test_main_praise_slot_normalization.cjs",
    "test_media_cache_policy.cjs",
    "test_media_preview_selection.cjs",
    "test_medley_bulk_paste.cjs",
    "test_no_output_leader.cjs",
    "test_offering_prayer_input.cjs",
    "test_praise_leader_defaults.cjs",
    "test_presenter_live_selection.cjs",
    "test_presenter_lyric_verse_gutter.cjs",
    "test_presenter_screen_detection_feedback.cjs",
    "test_presenter_verse_segments.cjs",
    "test_scripture_repair_display.cjs",
    "test_setlist_archive_display.cjs",
    "test_setlist_connected_view.cjs",
    "test_setlist_leader_rotation.cjs",
    "test_setlist_retry_and_deletion.cjs",
    "test_setlist_title_disambiguation.cjs",
    "test_source_empty_praise.cjs",
    "test_special_song_default_draft.cjs",
    "test_sunday_third_hymn_sync.cjs",
    "test_worship_asset_model.cjs",
    "test_worship_input_apply.cjs",
    "test_worship_input_examples.cjs",
    "test_worship_input_form.cjs",
    "test_worship_input_recognition.cjs",
    "test_worship_persistence_module_contract.cjs",
    "test_worship_read_performance.cjs",
    "test_worship_reprojected_slot.cjs",
    "test_worship_section_select.cjs",
    "test_worship_week.cjs",
)
CSS_NODE_TESTS = (
    "test_output_close_guard.cjs",
    "test_single_song.cjs",'test_app_runtime.cjs', 'test_ui_icons.cjs',
                  'test_remote_theme.cjs', 'test_bulletin.cjs')
SMOKES = (
    "smoke_broadcast_resolution.py",
    "smoke_audio_presence.py",
    "smoke_praise_groups.py",
    "smoke_single_song.py",
    "smoke_praise_selection.py",
    "smoke_single_song_lifecycle.py",
    "smoke_single_song_activation.py",
    "smoke_linked_song_input_hydration.py",
    "smoke_worship_native_version_picker.py",
    "smoke_native_praise_mode_reference.py",
    "smoke_presenter_return.py",
    "smoke_controller_slide_blocks.py",
    "smoke_section_label_display.py",
    "smoke_future_outline_consistency.py",
    "smoke_empty_presenter_inputs.py",
    "smoke_legacy_title_restore.py",
    "smoke_song_form_width.py",
    "smoke_input_feedback_sync.py",
    "smoke_medley_unlink.py",
    "smoke_editor_save_status.py",
    "smoke_service_browse_categories.py",
    "smoke_presenter_window_buttons.py",
    "smoke_presenter_freeze_refresh.py",
    "smoke_service_structural_order.py",
    "smoke_service_section_reorder.py",
    "smoke_special_service_order.py",
    "smoke_title_songform.py",
    "smoke_form_default_placeholder.py",
    "smoke_lyrics_form.py",
    "smoke_presenter_common_fit.py",
    "smoke_song_title_type.py",
    "smoke_meta_typography.py",
    "smoke_announcement_parentheses.py",
    "smoke_presenter_outline_refresh.py",
    "smoke_media_viewport_fit.py",
    "smoke_ready_stage_ratio.py",
    "smoke_media_source_identity.py",
    "smoke_transition_logo.py",
    "smoke_fullscreen_praise.py",
    "smoke_service_design.py",
    "smoke_announcement_type.py",
    "smoke_children_theme.py",
    "smoke_presenter_remote.py",
    "smoke_remote_preview.py",
    "smoke_remote_phone.py",
    "smoke_remote_panel.py",
    "smoke_remote_lifecycle.py",
    "smoke_remote_multi_lifecycle.py",
    "smoke_remote_adapter.py",
    "smoke_citation_output_navigation.py",
    "smoke_citation_live_position.py",
    "smoke_toast_right_panel.py",
    "smoke_update_progress.py",
    "smoke_remote_admin.py",
    "smoke_remote_directory.py",
    "smoke_remote_flow_edges.py",
    "smoke_save_shortcut.py",
    "smoke_unsaved_dialog_focus.py",
    "smoke_choir_input_default.py",
    "smoke_input_request_races.py",
    "smoke_calendar_save_order.py",
    "smoke_calendar_load_retry.py",
    "smoke_bulletin_input_e2e.py",
    "smoke_bulletin_print_reference.py",
    "smoke_bulletin_shell_print.py",
    "smoke_bulletin_forest.py",
    "smoke_bulletin_tov.py",
    "smoke_bulletin_swiss.py",
    "smoke_bulletin_worship_link.py",
    "smoke_bulletin_server_design.py",
    "smoke_bulletin_live_template.py",
    "smoke_bulletin_liturgy_order.py",
    "smoke_saved_bulletin_list.py",
    "smoke_live_update.py",
    "smoke_praise_input_keyboard.py",
    "smoke_department_input_ime.py",
    "smoke_background_nov_dec.py",
    "smoke_background_church_year.py",
    "smoke_calendar_late_failure.py",
    "smoke_bulletin_status_semantics.py",
    "smoke_praise_header_layout.py",
    "smoke_product_info.py",
    "smoke_internal_update.py",
    "smoke_remote_video.py",
    "smoke_reference_validation.py",
    "smoke_praise_atomic_save.py",
    "smoke_praise_discard_retry.py",
    "smoke_native_praise_discard.py",
    "smoke_praise_lifecycle.py",
    "smoke_presenter_freshness.py",
    "smoke_native_freshness_title.py",
    "smoke_title_metadata.py",
    "smoke_citation_sidebar.py",
    "smoke_upcoming_sidebar.py",
    "smoke_calendar_generated_readonly.py",
    "smoke_deck_original.py",
    "smoke_keynote_html.py",
    "smoke_keynote_cards.py",
    "smoke_presenter_media_rail.py",
    "smoke_keynote_browser.py",
    "smoke_keynote_media_parts.py",
    "smoke_shell_icons.py",
    "smoke_praise_progressive_loading.py",
    "smoke_version_output_title.py",
    "smoke_version_order.py",
    "smoke_version_audio_summary.py",
    "smoke_version_audio_input.py",
    "smoke_hymn_measures.py",
    "smoke_sidebar_control_affordance.py",
    "smoke_module_landings.py",
    "smoke_home_start.py",
    "smoke_ui_polish_consistency.py",
    "smoke_music_seek.py",
    "smoke_precise_mp3.py",
    "smoke_controller_music_layout.py",
    "smoke_citation_translation_editor.py",
    "smoke_disclosure_persistence.py",
    "smoke_explicit_worship_order.py",
    "smoke_section_editor_actions.py",
    "smoke_worship_undo.py",
    "smoke_draft_handoff.py",
    "smoke_source_metadata_validation.py",
    "smoke_server_state.py",
    "smoke_server_bulletin.py",
    "smoke_server_presenter_transport.py",
    "smoke_lyric_paragraph_boundaries.py",
    "smoke_hymn_reviewed.py",
    "smoke_praise_liturgical_section.py",
    "smoke_closing_hymn_projection.py",
    "smoke_manuals_layout.py",
    "smoke_department_tabs.py",
    "smoke_department_remote.py",
    "smoke_worship_live.py",
    "smoke_worship_edit_sync.py",
    "smoke_content_live.py",
    "smoke_operations_live.py",
    "smoke_archive_live.py",
    "smoke_setlist_return.py",
    "smoke_setlist_years.py",
    "smoke_calendar_years.py",
    "smoke_shared_settings_live.py",
    "smoke_scripture_live.py",
    "smoke_department_assignees.py",
    "smoke_service_entry.py",
    "smoke_page_tab_session.py",
    "smoke_form_label_spacing.py",
    "smoke_monitor_session.py",
    "smoke_monitor.py",
    "smoke_shell_session.py",
    "smoke_monitor_isolation.py",
    "smoke_version_row_alignment.py",
    "smoke_lyric_parentheses.py",
    "smoke_offering_projection.py",
    "smoke_offering_toggle.py",
    "smoke_offering_layout.py",
    "smoke_global_playback.py",
    "smoke_friday_music.py",
    "smoke_presenter_focus_view.py",
    "smoke_offline_worship.py",
    "smoke_presenter_thumb_scale.py",
    "smoke_preview_background.py",
    "smoke_presenter_emergency_mode.py",
    "smoke_presenter_navigation_polish.py",
    "smoke_presenter_left_input.py",
    "smoke_presenter_left_input_save.py",
    "smoke_element_header_actions.py",
    "smoke_header_save_draft_retention.py",
    "smoke_service_save_safety.py",
    "smoke_hymn_number_create_guard.py",
    "smoke_hymn_number_input_save.py",
    "smoke_praise_first_line_input.py",
    "smoke_praise_mutation_errors.py",
    "smoke_presenter_inline_editor.py",
    "smoke_inline_scripture_audit.py",
    "smoke_scripture_chapter_reference.py",
    "smoke_chromakey_edges.py",
    "smoke_holy_week_prayers.py",
    "smoke_preparation_service_matrix.py",
    "smoke_preparation_form_default.py",
    "smoke_seasonal_waiting_video.py",
    "smoke_presenter_focus.py",
    "smoke_presenter_background_policy.py",
    "smoke_output_session_isolation.py",
    "smoke_output_tab_lifetime.py",
    "smoke_output_restart.py",
    "smoke_disclosure_feedback.py",
    "smoke_control_rhythm.py",
    "smoke_editor_field_system.py",
    "smoke_deferred_board_scroll.py",
    "smoke_outline_late_scripture.py",
    "smoke_presenter_font_cache.py",
    "smoke_startup_bootstrap.py",
    "smoke_atomic_save_runtime.py",
    "smoke_worship_audio_bundle.py",
    "smoke_independent_photo_timing.py",
    "smoke_song_photo_timing.py",
    "smoke_video_end_transition.py",
    "smoke_children_audio_db.py",
    "smoke_children_audio_default.py",
    "smoke_praise_media.py",
    "smoke_reference_batch.py",
    "smoke_theme_bootstrap.py",
    "smoke_theme_switch.py",
    "smoke_scripture_aliases.py",
    "smoke_startup_projection.py",
    "smoke_home_startup_budget.py",
    "smoke_catalog_read_cache.py",
    "smoke_ui_font_cache.py",
    "smoke_stalled_download_recovery.py",
    "smoke_runtime_dependency_upgrade.py",
    "smoke_startup_overlap_recovery.py",
    "smoke_boot_loading_indicator.py",
    "smoke_boot_content_hash.py",
)

GOVERNANCE_TESTS = ("test_praise_id_transition.py", "test_readonly_bookkeeping.py", "test_worship_rule_guard.py", "solid_audit.py", "test_pages_gate.py", "test_internal_publication.py", "test_desktop_delta.py", "test_cloud_check.py", "test_smoke_media_http.py", "test_check_plan.py", "test_reuse_checks.py", "test_check_scope.py", "test_release_queue.py", "test_release_timing.py")


def selected_tests(shard_index=0, shard_count=1, *, smokes=None, node_tests=None):
    smokes = SMOKES if smokes is None else tuple(smokes)
    node_tests = NODE_TESTS if node_tests is None else tuple(node_tests)
    if shard_count < 1 or not 0 <= shard_index < shard_count:
        raise ValueError("shard index must be within a positive shard count")
    unit = GOVERNANCE_TESTS + node_tests if shard_index == 0 else ()
    if shard_count == 1:
        return unit + smokes
    # Durations affect scheduling only; the explicit allowlist owns coverage.
    import json
    timings = json.loads((ROOT / 'cloud/smoke_timings.json').read_text())
    groups = [[] for _ in range(shard_count)]
    loads = [7.0] + [0.0] * (shard_count - 1)  # unit/manual checks on shard 0
    for name in sorted(smokes, key=lambda name: -timings.get(name, 10.0)):
        target = min(range(shard_count), key=lambda index: loads[index])
        groups[target].append(name)
        loads[target] += timings.get(name, 10.0)
    return unit + tuple(groups[shard_index])


def scope_parameters():
    profile = os.environ.get('MINDEX_CHECK_PROFILE', 'full')
    if profile == 'full':
        return profile, SMOKES, NODE_TESTS
    if profile != 'css':
        raise ValueError('Unknown check profile')
    import json
    try:
        smokes = json.loads(os.environ['MINDEX_CHECK_SMOKES'])
        if (not isinstance(smokes, list) or not smokes
            or not all(isinstance(name, str) for name in smokes)
            or len(smokes) != len(set(smokes)) or not set(smokes) <= set(SMOKES)):
            raise ValueError('Invalid CSS screen selection')
    except (KeyError, TypeError, json.JSONDecodeError) as error:
        raise ValueError('Invalid CSS screen selection') from error
    return profile, tuple(smokes), CSS_NODE_TESTS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--shard-index", type=int, default=0)
    parser.add_argument("--shard-count", type=int, default=1)
    args = parser.parse_args()
    try:
        profile, smokes, node_tests = scope_parameters()
        selected = selected_tests(args.shard_index, args.shard_count, smokes=smokes, node_tests=node_tests)
    except ValueError as error:
        parser.error(str(error))
    env = dict(os.environ, MINDEX_SMOKE_OFFLINE="1")
    # Do not forward production credentials inherited from a developer shell.
    for key in list(env):
        if "SUPABASE" in key.upper():
            del env[key]
    started = time.monotonic()
    if args.shard_index == 0:
        print("RUN manual content/document consistency", flush=True)
        subprocess.run(["node", "tools/build_manual_docs.cjs", "--check"], cwd=ROOT, env=env, check=True, timeout=30)
    for name in selected:
        command = ["node" if name in NODE_TESTS else sys.executable, "tests/" + name]
        print("RUN", name, flush=True)
        test_started = time.monotonic()
        try:
            subprocess.run(command, cwd=ROOT, env=env, check=True, timeout=180)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
            print(f"::error::Offline check failed: {name} ({type(error).__name__})", flush=True)
            raise
        print(f"DONE {name}: {time.monotonic() - test_started:.1f}s", flush=True)
    label = "Cloud baseline" if args.shard_count == 1 else f"Cloud shard {args.shard_index + 1}/{args.shard_count} (not the whole gate)"
    print(f"PASS {profile} {label}: {len(selected)} entry points in {time.monotonic() - started:.1f}s")
    print("Not covered: full regression suite, production DB, original corpus, physical output, signed desktop packages.")

if __name__ == "__main__":
    main()
