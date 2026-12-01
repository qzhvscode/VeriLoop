from __future__ import annotations

from sqlalchemy import JSON, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class ModelRow(Base):
    __tablename__ = "constraint_model"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    document: Mapped[dict] = mapped_column(JSON)
    imported_at: Mapped[str | None] = mapped_column(String(64), nullable=True)


class RequirementRow(Base):
    __tablename__ = "requirement"
    pk: Mapped[int] = mapped_column(Integer, primary_key=True)
    model_id: Mapped[str] = mapped_column(ForeignKey("constraint_model.id"), index=True)
    item_id: Mapped[str] = mapped_column(String(128))
    text: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(32), server_default="未精化")
    clarification_question: Mapped[str | None] = mapped_column(Text, nullable=True)
    __table_args__ = (UniqueConstraint("model_id", "item_id"),)


class ConstraintItemRow(Base):
    __tablename__ = "constraint_item"
    pk: Mapped[int] = mapped_column(Integer, primary_key=True)
    model_id: Mapped[str] = mapped_column(ForeignKey("constraint_model.id"), index=True)
    item_id: Mapped[str] = mapped_column(String(128))
    category: Mapped[str] = mapped_column(String(32))
    content: Mapped[dict] = mapped_column(JSON)
    __table_args__ = (UniqueConstraint("model_id", "item_id"),)


class ReviewRecordRow(Base):
    __tablename__ = "review_record"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    item_pk: Mapped[int] = mapped_column(ForeignKey("constraint_item.pk"), index=True)
    decision: Mapped[str] = mapped_column(String(32))
    reviewer: Mapped[str] = mapped_column(String(255))
    at: Mapped[str] = mapped_column(String(64))
    comment: Mapped[str] = mapped_column(Text)


class BaselineRow(Base):
    __tablename__ = "baseline"
    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    model_id: Mapped[str] = mapped_column(ForeignKey("constraint_model.id"))
    parent: Mapped[str | None] = mapped_column(
        ForeignKey("baseline.id", name="fk_baseline_parent"), nullable=True
    )
    created_at: Mapped[str] = mapped_column(String(64))
    approved_by: Mapped[str] = mapped_column(String(255))
    change_request: Mapped[str | None] = mapped_column(
        ForeignKey("change_request.id", name="fk_baseline_change_request"), nullable=True
    )
    content_hash: Mapped[str] = mapped_column(String(64))
    snapshot: Mapped[dict] = mapped_column(JSON)


class ChangeRequestRow(Base):
    __tablename__ = "change_request"
    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    content: Mapped[dict] = mapped_column(JSON)
    model_id: Mapped[str | None] = mapped_column(
        ForeignKey("constraint_model.id", name="fk_change_request_model"), nullable=True
    )


class DefinitionChangeRow(Base):
    __tablename__ = "definition_change"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    model_id: Mapped[str] = mapped_column(ForeignKey("constraint_model.id"))
    target_id: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(16))
    changed_by: Mapped[str] = mapped_column(Text)
    changed_at: Mapped[str] = mapped_column(String(64))
    operation: Mapped[str] = mapped_column(String(16))
    before: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    after: Mapped[dict] = mapped_column(JSON)
    __table_args__ = (Index("ix_definition_change_model_time", "model_id", "changed_at", "id"),)


class TraceLinkRow(Base):
    __tablename__ = "trace_link"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    source: Mapped[str] = mapped_column(String(128))
    target: Mapped[str] = mapped_column(String(128))
    kind: Mapped[str] = mapped_column(String(32))
    baseline_id: Mapped[str | None] = mapped_column(ForeignKey("baseline.id"), nullable=True)
    __table_args__ = (
        UniqueConstraint("baseline_id", "source", "target", "kind"),
        Index("ix_trace_link_source", "source"),
        Index("ix_trace_link_target", "target"),
    )


class DerivationRow(Base):
    __tablename__ = "derivation"
    baseline_id: Mapped[str] = mapped_column(ForeignKey("baseline.id"), primary_key=True)
    derived_at: Mapped[str | None] = mapped_column(String(64), nullable=True)


class TestCaseRow(Base):
    __tablename__ = "test_case"
    pk: Mapped[int] = mapped_column(Integer, primary_key=True)
    baseline_id: Mapped[str] = mapped_column(ForeignKey("baseline.id"), index=True)
    case_id: Mapped[str] = mapped_column(String(128))
    position: Mapped[int] = mapped_column(Integer)
    content: Mapped[dict] = mapped_column(JSON)
    __table_args__ = (UniqueConstraint("baseline_id", "case_id"),)


class TestRunRow(Base):
    __tablename__ = "test_run"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    baseline_id: Mapped[str] = mapped_column(ForeignKey("baseline.id"), index=True)
    mode: Mapped[str] = mapped_column(String(32))
    target: Mapped[str] = mapped_column(String(512))
    started_at: Mapped[str] = mapped_column(String(64))
    finished_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(32))
    selected_case_ids: Mapped[list] = mapped_column(JSON)


class ExecutionRow(Base):
    __tablename__ = "execution"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    run_id: Mapped[str] = mapped_column(ForeignKey("test_run.id"), index=True)
    case_pk: Mapped[int] = mapped_column(
        ForeignKey("test_case.pk", ondelete="RESTRICT"), index=True
    )
    started_at: Mapped[str] = mapped_column(String(64))
    finished_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    prep: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    actual: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    verdict: Mapped[str | None] = mapped_column(String(32), nullable=True)
    verdict_detail: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    corrected_verdict: Mapped[str | None] = mapped_column(String(32), nullable=True)
    correction_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    corrected_by: Mapped[str | None] = mapped_column(String(255), nullable=True)
    corrected_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    __table_args__ = (UniqueConstraint("run_id", "case_pk", name="uq_execution_run_case"),)


class DefectRow(Base):
    __tablename__ = "defect"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    execution_id: Mapped[str] = mapped_column(
        ForeignKey("execution.id", ondelete="RESTRICT"), index=True
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32))
    created_at: Mapped[str] = mapped_column(String(64))
    confirmed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    closed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
