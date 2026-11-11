from __future__ import annotations

from sqlalchemy import JSON, ForeignKey, Integer, String, Text, UniqueConstraint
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
    parent: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64))
    approved_by: Mapped[str] = mapped_column(String(255))
    change_request: Mapped[str | None] = mapped_column(String(128), nullable=True)
    content_hash: Mapped[str] = mapped_column(String(64))
    snapshot: Mapped[dict] = mapped_column(JSON)


class ChangeRequestRow(Base):
    __tablename__ = "change_request"
    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    content: Mapped[dict] = mapped_column(JSON)


class TraceLinkRow(Base):
    __tablename__ = "trace_link"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    source: Mapped[str] = mapped_column(String(128))
    target: Mapped[str] = mapped_column(String(128))
    kind: Mapped[str] = mapped_column(String(32))
    baseline_id: Mapped[str | None] = mapped_column(ForeignKey("baseline.id"), nullable=True)
    __table_args__ = (UniqueConstraint("baseline_id", "source", "target", "kind"),)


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


class ExecutionRecordRow(Base):
    __tablename__ = "execution_record"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    case_pk: Mapped[int] = mapped_column(
        ForeignKey("test_case.pk", ondelete="RESTRICT"), index=True
    )
    recorded_at: Mapped[str] = mapped_column(String(64))
    evidence: Mapped[list] = mapped_column(JSON)
    state: Mapped[str] = mapped_column(String(16), server_default="observed")
    completed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_kind: Mapped[str | None] = mapped_column(String(32), nullable=True)
