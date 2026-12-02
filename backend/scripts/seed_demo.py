"""Opt-in demo only; refuses to seed unless --confirm-demo is supplied."""
import argparse
from datetime import date
from decimal import Decimal

from sqlalchemy import select, text

from app.core.db import SessionLocal
from app.models.entities import Customer, Job, JobTag, Profile, Role
from app.models.phase2 import Material, PurchaseOrder, Supplier
from app.schemas.admin import CustomerIn, JobCreate, RoleIn, TagIn
from app.services.admin import save_customer, save_job, save_role, save_tag


def main() -> None:
    parser = argparse.ArgumentParser(description="Insert clearly labelled DEMO records")
    parser.add_argument("--confirm-demo", action="store_true", required=True)
    parser.parse_args()
    with SessionLocal() as db, db.begin():
        db.execute(text('SELECT pg_advisory_xact_lock(7719042)'))
        actor = db.scalar(select(Profile.id).join(Role).where(Role.is_system, Profile.is_active).limit(1))
        if actor is None:
            raise SystemExit("Create a Super Admin first")
        db.execute(text("SELECT set_config('app.current_user_id', :uid, true)"), {"uid": str(actor)})
        customers = []
        for n in (1, 2):
            customer = db.scalar(select(Customer).where(Customer.name == f'DEMO Customer {n}'))
            customers.append(customer or save_customer(db, CustomerIn(name=f'DEMO Customer {n}')))
        for n in range(1, 4):
            job = db.scalar(select(Job).where(Job.job_number == f'DEMO-{n:03}'))
            if job is None:
                job = save_job(db, JobCreate(job_number=f"DEMO-{n:03}", customer_id=customers[n % 2].id,
                                   po_number=f"DEMO-PO-{n}", po_value=Decimal("100000"),
                                   tags=[]))
            if db.scalar(select(JobTag.id).where(JobTag.job_id == job.id, JobTag.tag_number == f'{n}01A')) is None:
                save_tag(db, job.id, TagIn(tag_number=f'{n}01A', item_description='DEMO equipment',
                                          quantity=Decimal('1'), item_rate=Decimal('100000')))
        supplier = db.scalar(select(Supplier).where(Supplier.name == 'DEMO Supplier'))
        if supplier is None:
            supplier = Supplier(name="DEMO Supplier", contact_person="DEMO Contact")
        material = db.scalar(select(Material).where(Material.name == 'DEMO Steel',
            Material.specification == 'DEMO 10mm', Material.make == 'DEMO Make'))
        if material is None:
            material = Material(name="DEMO Steel", specification="DEMO 10mm", make="DEMO Make", unit_of_measure="kg")
        db.add_all([supplier, material])
        db.flush()
        if db.scalar(select(PurchaseOrder.id).where(PurchaseOrder.po_number == 'DEMO-PO-STOCK')) is None:
            db.add(PurchaseOrder(po_number="DEMO-PO-STOCK", po_date=date.today(), supplier_id=supplier.id, status="open"))
        for name in ("Accounts", "Sales", "Stores", "Production", "Quality"):
            if db.scalar(select(Role.id).where(Role.name == name)) is None:
                save_role(db, RoleIn(name=name, description="DEMO role; assign permissions before use"), actor)
    print("DEMO records are ready. Existing records preserved; new demo roles start without permissions.")


if __name__ == "__main__":
    main()
