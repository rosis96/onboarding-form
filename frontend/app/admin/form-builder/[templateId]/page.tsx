import { TemplateEditor } from "@/components/form-builder/editor";

export default async function FormBuilderEditorPage({ params }: { params: Promise<{ templateId: string }> }) {
  const { templateId } = await params;
  return <TemplateEditor templateId={templateId} />;
}
