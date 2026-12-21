-- Allow 'image_background' in presets and history tool CHECK constraints

alter table public.presets
  drop constraint if exists presets_tool_check;

alter table public.presets
  add constraint presets_tool_check check (
    tool in (
      'pdf_compress',
      'image_compress',
      'image_background',
      'image_resize',
      'image_convert',
      'image_to_pdf',
      'pdf_to_image',
      'pdf_merge',
      'image_upscale'
    )
  );

alter table public.history
  drop constraint if exists history_tool_check;

alter table public.history
  add constraint history_tool_check check (
    tool in (
      'pdf_compress',
      'image_compress',
      'image_background',
      'image_resize',
      'image_convert',
      'image_to_pdf',
      'pdf_to_image',
      'pdf_merge',
      'image_upscale'
    )
  );
